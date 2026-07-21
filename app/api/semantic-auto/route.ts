import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

// ── Types ─────────────────────────────────────────────────────────────────────

const INFERENCE_ID = ".elser-2-elastic";

const SEMANTIC_CANDIDATE_FIELDS = new Set([
  "title",
  "description",
  "body",
  "content",
  "summary",
  "headings",
  "text",
  "abstract",
  "overview",
  "details",
]);

interface FieldRecommendation {
  name: string;
  type: string;
  recommended: boolean;
  reason: string;
}

interface SemanticAutoRequest {
  action: "analyze" | "setup" | "status";
  index: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function semanticIndexName(index: string): string {
  return `${index}-semantic`;
}

function isSemanticCandidate(fieldName: string, fieldType: string): boolean {
  const lower = fieldName.toLowerCase();
  // Direct name match
  if (SEMANTIC_CANDIDATE_FIELDS.has(lower)) return true;
  // Suffix match (e.g. page_title, meta_description)
  for (const candidate of Array.from(SEMANTIC_CANDIDATE_FIELDS)) {
    if (lower.endsWith(`_${candidate}`) || lower.startsWith(`${candidate}_`)) return true;
  }
  // Must be a text type
  return fieldType === "text" && lower.length > 3;
}

// ── action=analyze ────────────────────────────────────────────────────────────

async function analyzeIndex(index: string) {
  const es = getESClient();
  const mapping = await es.indices.getMapping({ index });
  const indexMapping = mapping[index] ?? Object.values(mapping)[0];
  const properties = indexMapping?.mappings?.properties ?? {};

  const fields: FieldRecommendation[] = [];
  let hasSemanticFields = false;

  function walk(props: Record<string, { type?: string; properties?: Record<string, unknown> }>, prefix = "") {
    for (const [name, def] of Object.entries(props)) {
      const fullName = prefix ? `${prefix}.${name}` : name;
      const fieldType = def.type ?? "object";

      if (fieldType === "semantic_text") {
        hasSemanticFields = true;
        fields.push({
          name: fullName,
          type: fieldType,
          recommended: false,
          reason: "Already a semantic_text field",
        });
        continue;
      }

      if (def.properties) {
        walk(def.properties as Record<string, { type?: string; properties?: Record<string, unknown> }>, fullName);
        continue;
      }

      const recommended = (fieldType === "text") && isSemanticCandidate(name, fieldType);
      fields.push({
        name: fullName,
        type: fieldType,
        recommended,
        reason: recommended
          ? `Text field "${name}" is a good candidate for semantic search — matches known content field patterns`
          : fieldType !== "text"
          ? `Not a text field (${fieldType})`
          : `Text field but name does not match known semantic content patterns`,
      });
    }
  }

  walk(properties as Record<string, { type?: string; properties?: Record<string, unknown> }>);

  return {
    fields,
    hasSemanticFields,
    suggestedInferenceId: INFERENCE_ID,
  };
}

// ── action=setup ──────────────────────────────────────────────────────────────

async function setupSemanticIndex(index: string) {
  const es = getESClient();
  const destIndex = semanticIndexName(index);

  // Get source mappings
  const mapping = await es.indices.getMapping({ index });
  const indexMapping = mapping[index] ?? Object.values(mapping)[0];
  const sourceProps = (indexMapping?.mappings?.properties ?? {}) as Record<
    string,
    { type?: string; properties?: Record<string, unknown> }
  >;

  // Identify candidate fields
  const candidateFields: string[] = [];
  for (const [name, def] of Object.entries(sourceProps)) {
    const fieldType = def.type ?? "object";
    if (fieldType === "text" && isSemanticCandidate(name, fieldType)) {
      candidateFields.push(name);
    }
  }

  // Build destination mapping: copy original + add _semantic variants
  const destProperties: Record<string, unknown> = { ...sourceProps };
  for (const field of candidateFields) {
    destProperties[`${field}_semantic`] = {
      type: "semantic_text",
      inference_id: INFERENCE_ID,
    };
  }

  // Create destination index
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (es.indices.create as any)({
    index: destIndex,
    mappings: { properties: destProperties },
    settings: { number_of_shards: 1, number_of_replicas: 0 },
  });

  // Build Painless script to copy fields
  const scriptLines = candidateFields
    .map((f) => `if (ctx._source.containsKey('${f}')) { ctx._source['${f}_semantic'] = ctx._source['${f}']; }`)
    .join(" ");

  // Trigger async reindex
  const reindexResult = await es.reindex({
    wait_for_completion: false,
    source: { index },
    dest: { index: destIndex },
    script: {
      source: scriptLines || "// no semantic fields to copy",
      lang: "painless",
    },
  });

  return {
    created: true,
    semanticIndex: destIndex,
    taskId: String(reindexResult.task ?? ""),
    fieldsAdded: candidateFields.map((f) => `${f}_semantic`),
  };
}

// ── action=status ─────────────────────────────────────────────────────────────

async function getStatus(index: string) {
  const es = getESClient();
  const destIndex = semanticIndexName(index);

  let sourceCount = 0;
  let semanticCount = 0;

  try {
    const res = await es.count({ index });
    sourceCount = res.count;
  } catch { /* source may not exist */ }

  try {
    const res = await es.count({ index: destIndex });
    semanticCount = res.count;
  } catch { /* semantic index may not exist yet */ }

  const progress_pct =
    sourceCount > 0 ? Math.round((semanticCount / sourceCount) * 100) : 0;

  return {
    sourceCount,
    semanticCount,
    progress_pct,
    ready: semanticCount > 0 && semanticCount >= sourceCount,
    semanticIndex: destIndex,
  };
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SemanticAutoRequest;
    const { action, index } = body;

    if (!index) {
      return NextResponse.json({ error: "index is required" }, { status: 400 });
    }

    if (action === "analyze") {
      const result = await analyzeIndex(index);
      return NextResponse.json(result);
    }

    if (action === "setup") {
      const result = await setupSemanticIndex(index);
      return NextResponse.json(result);
    }

    if (action === "status") {
      const result = await getStatus(index);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "action must be analyze, setup, or status" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
