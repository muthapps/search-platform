import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import { executeSearch } from "@/lib/search";
import { getSchema, schemaFromMappings } from "@/lib/schema";
import type { IndexSchema } from "@/types";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PipelineConfig {
  rewriteQuery?: boolean;
  extractEntities?: boolean;
  applyRules?: boolean;
  rerank?: boolean;
  expandSynonyms?: boolean;
}

interface NEREntity {
  text: string;
  label: string;
  score: number;
}

interface QueryRewrite {
  rule: string;
  before: string;
  after: string;
}

interface RuleApplied {
  name: string;
  action: string;
}

interface PipelineMeta {
  originalQuery: string;
  finalQuery: string;
  nerEntities: NEREntity[];
  queryRewrites: QueryRewrite[];
  rulesApplied: RuleApplied[];
  filtersInjected: string[];
  rerankApplied: boolean;
  searchMode: string;
}

interface PipelineRunRequest {
  query: string;
  index?: string;
  mode?: "keyword" | "semantic" | "hybrid" | "reranked";
  pipeline?: PipelineConfig;
}

interface HitResult {
  rank: number;
  title: string;
  url: string;
  domain: string;
  description: string;
  score: number;
  rerankScore?: number;
}

// ── Query rewrite rules ───────────────────────────────────────────────────────

const REWRITE_RULES: Array<{ rule: string; pattern: RegExp; replacement: string }> = [
  { rule: "HARP→HealthierLife", pattern: /\bHARP\b/gi, replacement: "HealthierLife" },
  { rule: "fidelis→Fidelis Care", pattern: /\bfidelis\b/gi, replacement: "Fidelis Care" },
  { rule: "MC+→Medicaid", pattern: /\bMC\+\b/g, replacement: "Medicaid" },
  { rule: "hmo→HMO", pattern: /\bhmo\b/gi, replacement: "HMO" },
  { rule: "pcp→Primary Care Provider", pattern: /\bpcp\b/gi, replacement: "Primary Care Provider" },
];

function applyQueryRewrites(query: string): { finalQuery: string; rewrites: QueryRewrite[] } {
  let finalQuery = query;
  const rewrites: QueryRewrite[] = [];

  for (const { rule, pattern, replacement } of REWRITE_RULES) {
    const before = finalQuery;
    finalQuery = finalQuery.replace(pattern, replacement);
    if (finalQuery !== before) {
      rewrites.push({ rule, before, after: finalQuery });
    }
  }

  return { finalQuery, rewrites };
}

// ── NER ───────────────────────────────────────────────────────────────────────

async function runNER(query: string): Promise<NEREntity[]> {
  try {
    const es = getESClient();
    const response = await es.ml.inferTrainedModel({
      model_id: "elastic__distilbert-base-uncased-finetuned-conll03-english",
      docs: [{ text_field: query }],
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const results = (response as any).inference_results;
    if (!Array.isArray(results) || results.length === 0) return [];
    const entities = results[0]?.entities;
    if (!Array.isArray(entities)) return [];
    return entities
      .filter((e: { entity?: string; class_name?: string }) => e.entity && e.class_name)
      .map((e: { entity: string; class_name: string; score?: number }) => ({
        text: e.entity,
        label: e.class_name,
        score: e.score ?? 1.0,
      }));
  } catch {
    return [];
  }
}

// ── Rules Engine ──────────────────────────────────────────────────────────────

interface PlatformRule {
  name: string;
  enabled: boolean;
  priority: number;
  trigger: string;
  triggerValue?: string;
  action: string;
  actionValue?: string;
  boost?: number;
  filter?: Record<string, unknown>;
}

async function matchRules(query: string, index: string): Promise<RuleApplied[]> {
  try {
    const es = getESClient();
    const rulesIndex = INDICES.rules;
    const exists = await es.indices.exists({ index: rulesIndex });
    if (!exists) return [];

    const res = await es.search({
      index: rulesIndex,
      size: 50,
      query: {
        bool: {
          filter: [
            { term: { enabled: true } },
            {
              bool: {
                should: [
                  { term: { schemaId: index } },
                  { bool: { must_not: { exists: { field: "schemaId" } } } },
                ],
              },
            },
          ],
        },
      },
      sort: [{ priority: { order: "desc" } }],
    });

    const rules = res.hits.hits.map((h) => h._source as PlatformRule);
    const applied: RuleApplied[] = [];
    const lq = query.toLowerCase();

    for (const rule of rules) {
      let matches = false;
      if (rule.trigger === "always") {
        matches = true;
      } else if (rule.trigger === "query_match" && rule.triggerValue) {
        matches = lq.includes(rule.triggerValue.toLowerCase());
      } else if (rule.trigger === "regex" && rule.triggerValue) {
        try { matches = new RegExp(rule.triggerValue, "i").test(query); } catch { /* skip */ }
      }
      if (matches) {
        applied.push({ name: rule.name, action: rule.action });
      }
    }

    return applied;
  } catch {
    return [];
  }
}

// ── Synonym expansion ─────────────────────────────────────────────────────────

async function expandSynonyms(query: string): Promise<string[]> {
  try {
    const es = getESClient();
    const exists = await es.indices.exists({ index: INDICES.ontology });
    if (!exists) return [];

    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const synonyms: string[] = [];

    for (const term of terms) {
      const res = await es.search({
        index: INDICES.ontology,
        size: 5,
        query: {
          bool: {
            should: [
              { term: { term: term } },
              { term: { synonyms: term } },
            ],
          },
        },
      });
      for (const hit of res.hits.hits) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const src = hit._source as any;
        if (src?.synonyms && Array.isArray(src.synonyms)) {
          synonyms.push(...src.synonyms.filter((s: string) => s !== term));
        }
      }
    }

    return Array.from(new Set(synonyms));
  } catch {
    return [];
  }
}

// ── Reranker ──────────────────────────────────────────────────────────────────

async function rerankHits(
  query: string,
  hits: HitResult[]
): Promise<HitResult[]> {
  if (hits.length === 0) return hits;
  try {
    const es = getESClient();
    const docs = hits.map((h) =>
      ({ text_field: `${h.title}. ${h.description}`.trim() || h.url })
    );

    const response = await es.ml.inferTrainedModel({
      model_id: ".jina-reranker-v3",
      docs,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      inference_config: { text_similarity: { span_question: query } } as any,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const results = (response as any).inference_results;
    if (!Array.isArray(results) || results.length !== hits.length) return hits;

    const scored = hits.map((hit, i) => ({
      hit,
      rerankScore: (results[i]?.predicted_value as number) ?? hit.score,
    }));
    scored.sort((a, b) => b.rerankScore - a.rerankScore);

    return scored.map(({ hit, rerankScore }, idx) => ({
      ...hit,
      rank: idx + 1,
      rerankScore,
    }));
  } catch {
    return hits;
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as PipelineRunRequest;
    const originalQuery = body.query || "";
    const index = body.index || "healthcare-providers";
    const mode = body.mode || "keyword";
    const pipeline: PipelineConfig = body.pipeline ?? {};
    const startTime = Date.now();

    // Step 1: Parallel pre-processing
    const [nerEntities, rulesApplied, synonyms] = await Promise.all([
      pipeline.extractEntities && originalQuery
        ? runNER(originalQuery)
        : Promise.resolve<NEREntity[]>([]),
      pipeline.applyRules && originalQuery
        ? matchRules(originalQuery, index)
        : Promise.resolve<RuleApplied[]>([]),
      pipeline.expandSynonyms && originalQuery
        ? expandSynonyms(originalQuery)
        : Promise.resolve<string[]>([]),
    ]);

    // Step 2: Query rewrite (client-side, fast)
    let finalQuery = originalQuery;
    let queryRewrites: QueryRewrite[] = [];
    if (pipeline.rewriteQuery && originalQuery) {
      const rewritten = applyQueryRewrites(originalQuery);
      finalQuery = rewritten.finalQuery;
      queryRewrites = rewritten.rewrites;
    }

    // Incorporate synonyms into query if found
    if (synonyms.length > 0) {
      finalQuery = `${finalQuery} ${synonyms.slice(0, 5).join(" ")}`;
    }

    // Step 3: Build enriched search query from NER results
    const filtersInjected: string[] = [];
    const extraFilters: Record<string, unknown>[] = [];
    const extraBoosts: Record<string, unknown>[] = [];

    const locEntities = nerEntities.filter((e) => e.label === "LOC");
    const orgEntities = nerEntities.filter((e) => e.label === "ORG");

    if (locEntities.length > 0) {
      for (const loc of locEntities) {
        const filter = `domain contains "${loc.text}" OR path contains "${loc.text}"`;
        filtersInjected.push(filter);
        extraFilters.push({
          bool: {
            should: [
              { wildcard: { domain: { value: `*${loc.text.toLowerCase()}*` } } },
              { match: { url: loc.text } },
            ],
          },
        });
      }
    }

    if (orgEntities.length > 0) {
      for (const org of orgEntities) {
        extraBoosts.push({
          match: { title: { query: org.text, boost: 2.5 } },
        });
      }
    }

    // Load schema for executeSearch
    let schema: IndexSchema | null = null;
    try { schema = await getSchema(index); } catch { /* ignore */ }
    if (!schema || schema.fields.length === 0) {
      try { schema = await schemaFromMappings(index); } catch { /* ignore */ }
    }

    // Step 3: Execute search
    const searchResult = await executeSearch(
      {
        query: finalQuery || "*",
        filters: {},
        page: 1,
        hitsPerPage: 20,
        searchMode: mode === "reranked" ? "hybrid" : mode,
        schemaId: index,
      },
      schema!
    );

    // Map raw hits to HitResult shape
    let hits: HitResult[] = searchResult.hits.map((h, i) => ({
      rank: i + 1,
      title: String(h.source?.title ?? ""),
      url: String(h.source?.url ?? h.id ?? ""),
      domain: String(h.source?.domain ?? ""),
      description: String(h.source?.description ?? ""),
      score: h.score,
    }));

    // Step 4: Rerank if requested
    let rerankApplied = false;
    if (pipeline.rerank || mode === "reranked") {
      hits = await rerankHits(finalQuery || originalQuery, hits);
      rerankApplied = true;
    }

    const took = Date.now() - startTime;

    const pipelineMeta: PipelineMeta = {
      originalQuery,
      finalQuery: finalQuery || originalQuery,
      nerEntities,
      queryRewrites,
      rulesApplied,
      filtersInjected,
      rerankApplied,
      searchMode: mode,
    };

    return NextResponse.json({
      hits,
      total: searchResult.total,
      took,
      pipeline: pipelineMeta,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
