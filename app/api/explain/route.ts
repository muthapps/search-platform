import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

// ── Types ─────────────────────────────────────────────────────────────────────

interface TermScore {
  term: string;
  score: number;
  tf: number;
  idf: number;
}

interface FieldExplanation {
  field: string;
  score: number;
  terms: TermScore[];
}

interface ExplanationResult {
  totalScore: number;
  fields: FieldExplanation[];
}

interface ExplainDetail {
  value: number;
  description: string;
  details?: ExplainDetail[];
}

// ── Explanation tree parser ───────────────────────────────────────────────────

/**
 * Recursively walk the ES explain tree collecting per-field TF-IDF info.
 */
function parseExplainTree(
  detail: ExplainDetail,
  fieldMap: Map<string, FieldExplanation>
): void {
  const desc = detail.description ?? "";

  // Leaf node: weight(field:term in doc) …
  const weightMatch = desc.match(/^weight\(([^:]+):(\S+)\s/);
  if (weightMatch) {
    const field = weightMatch[1];
    const term = weightMatch[2];
    const score = detail.value;

    // Dig into children for tf and idf values
    let tf = 0;
    let idf = 0;

    const tfDetail = detail.details?.find((d) =>
      d.description.startsWith("tf,")
    );
    const idfDetail = detail.details?.find((d) =>
      d.description.startsWith("idf,")
    );

    if (tfDetail) tf = tfDetail.value;
    if (idfDetail) idf = idfDetail.value;

    if (!fieldMap.has(field)) {
      fieldMap.set(field, { field, score: 0, terms: [] });
    }
    const fe = fieldMap.get(field)!;
    fe.score += score;
    fe.terms.push({ term, score, tf, idf });
    return;
  }

  // Recurse into children
  if (detail.details) {
    for (const child of detail.details) {
      parseExplainTree(child, fieldMap);
    }
  }
}

function buildExplanation(explainDetail: ExplainDetail): ExplanationResult {
  const totalScore = explainDetail.value;
  const fieldMap = new Map<string, FieldExplanation>();
  parseExplainTree(explainDetail, fieldMap);

  // Sort fields by score descending
  const fields = Array.from(fieldMap.values()).sort((a, b) => b.score - a.score);
  // Sort terms within each field by score descending
  for (const fe of fields) {
    fe.terms.sort((a, b) => b.score - a.score);
  }

  return { totalScore, fields };
}

// ── Summary generator ─────────────────────────────────────────────────────────

function buildSummary(explanation: ExplanationResult): string {
  if (explanation.fields.length === 0) {
    return "No significant term matches found for this query.";
  }

  const topField = explanation.fields[0];
  const topTerm = topField.terms[0];

  if (!topTerm) {
    return `Matched in field '${topField.field}' with score ${topField.score.toFixed(3)}.`;
  }

  return (
    `Matched '${topTerm.term}' strongly in ${topField.field} ` +
    `(TF=${topTerm.tf.toFixed(2)}, IDF=${topTerm.idf.toFixed(2)}, score=${topTerm.score.toFixed(3)}).`
  );
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      query,
      docId,
      index = "healthcare-providers",
      mode,
    }: { query: string; docId: string; index?: string; mode?: string } = body;

    if (!query || !docId) {
      return NextResponse.json(
        { error: "query and docId are required" },
        { status: 400 }
      );
    }

    const es = getESClient();

    // 1. Fetch the document
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getResp = await es.get<any>({ index, id: docId });
    const src = getResp._source ?? {};

    const document = {
      id: docId,
      title: src.title ?? "",
      url: src.url ?? "",
      description: src.description ?? "",
      domain: src.domain ?? "",
      body: src.body as string | undefined,
    };

    // 2. Call _explain
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const explainResp = await es.explain<any>({
      index,
      id: docId,
      query: {
        multi_match: {
          query,
          fields: ["title^3", "description^2", "headings", "body"],
        },
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawExplanation = (explainResp as any).explanation as ExplainDetail | undefined;

    let explanation: ExplanationResult = { totalScore: 0, fields: [] };
    if (rawExplanation) {
      explanation = buildExplanation(rawExplanation);
    }

    const summary = buildSummary(explanation);

    // 3. Optionally call Jina reranker
    let rerankScore: number | undefined;
    if (mode === "reranked") {
      try {
        const rerankInput = [
          `${document.title}. ${document.description}`.trim(),
        ];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rerankResp = await (es.inference as any).inference({
          inference_id: ".jina-reranker-v3",
          task_type: "rerank",
          input: rerankInput,
          query,
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const reranked = (rerankResp as any)?.rerank;
        if (Array.isArray(reranked) && reranked.length > 0) {
          rerankScore = reranked[0].relevance_score ?? reranked[0].score;
        }
      } catch {
        // rerank is best-effort; leave rerankScore undefined
      }
    }

    return NextResponse.json({
      document,
      explanation,
      ...(rerankScore !== undefined ? { rerankScore } : {}),
      summary,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
