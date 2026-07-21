import { NextRequest, NextResponse } from "next/server";
import { executeSearch } from "@/lib/search";
import { getSchema, schemaFromMappings } from "@/lib/schema";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { IndexSchema, SearchRequest, BusinessRule } from "@/types";

// ── Pipeline types ────────────────────────────────────────────────────────────

interface PipelineConfig {
  applyNER?: boolean;
  applyRules?: boolean;
  applyQueryIntelligence?: boolean;
}

interface NEREntity {
  text: string;
  label: string;
}

interface PipelineApplied {
  nerEntities?: NEREntity[];
  rulesMatched?: string[];
  queryRewritten?: string;
  rerankApplied?: boolean;
  searchMode: string;
}

// ── NER via ML inference ──────────────────────────────────────────────────────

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
      .map((e: { entity: string; class_name: string }) => ({
        text: e.entity,
        label: e.class_name,
      }));
  } catch {
    return [];
  }
}

// ── Fetch fired rules for a query ─────────────────────────────────────────────

async function getFiredRuleNames(query: string, schemaId: string): Promise<string[]> {
  try {
    const es = getESClient();
    const ruleIndex = INDICES.rules;
    const exists = await es.indices.exists({ index: ruleIndex });
    if (!exists) return [];

    const ruleRes = await es.search({
      index: ruleIndex,
      size: 50,
      query: {
        bool: {
          filter: [
            { term: { schemaId } },
            { term: { enabled: true } },
          ],
        },
      },
      sort: [{ priority: { order: "desc" } }],
    });

    const rules = ruleRes.hits.hits.map((h) => h._source as BusinessRule);
    const fired: string[] = [];

    for (const rule of rules) {
      if (rule.trigger === "always") {
        fired.push(rule.name);
      } else if (
        rule.trigger === "query_match" &&
        rule.triggerValue &&
        query.toLowerCase().includes(rule.triggerValue.toLowerCase())
      ) {
        fired.push(rule.name);
      }
    }

    return fired;
  } catch {
    return [];
  }
}

// ── Reranker via inference API ────────────────────────────────────────────────

async function rerank(
  query: string,
  hits: Array<{ id: string; score: number; source: Record<string, unknown>; highlight?: Record<string, string[]> }>
): Promise<typeof hits> {
  if (hits.length === 0) return hits;
  try {
    const es = getESClient();
    // Build text snippets from source for reranking
    const docs = hits.map((h) => {
      const textContent = Object.values(h.source)
        .filter((v) => typeof v === "string")
        .slice(0, 3)
        .join(" ");
      return { text_field: textContent || h.id };
    });

    const response = await es.ml.inferTrainedModel({
      model_id: "cross-encoder/ms-marco-MiniLM-L-6-v2",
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
    return scored.map(({ hit, rerankScore }) => ({ ...hit, score: rerankScore }));
  } catch {
    // If reranker model is unavailable, return original order
    return hits;
  }
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as Partial<SearchRequest> & {
      indexName?: string;
      pipelineConfig?: PipelineConfig;
    };

    const indexName = body.indexName ?? body.schemaId ?? "healthcare-providers";
    const searchMode = (body.searchMode || "keyword") as import("@/lib/search").SearchMode;
    const pipelineConfig: PipelineConfig = body.pipelineConfig ?? {};

    const searchReq: SearchRequest = {
      query: body.query || "*",
      filters: body.filters || {},
      page: body.page || 1,
      hitsPerPage: body.hitsPerPage || 10,
      sort: body.sort,
      searchMode,
      schemaId: indexName,
    };

    // Try saved schema first, fall back to live mappings
    let schema: IndexSchema | null = null;
    try { schema = await getSchema(indexName); } catch { /* ignore */ }
    if (!schema || schema.fields.length === 0) {
      schema = await schemaFromMappings(indexName);
    }

    // Run pipeline pre-processing in parallel
    const [nerEntities, rulesMatched] = await Promise.all([
      pipelineConfig.applyNER && searchReq.query !== "*"
        ? runNER(searchReq.query)
        : Promise.resolve(undefined),
      pipelineConfig.applyRules && searchReq.query !== "*"
        ? getFiredRuleNames(searchReq.query, indexName)
        : Promise.resolve(undefined),
    ]);

    // Execute core search
    const result = await executeSearch(searchReq, schema);

    // Apply reranker post-processing if requested
    let rerankApplied = false;
    let hits = result.hits;
    if (searchMode === "reranked" && searchReq.query !== "*") {
      hits = await rerank(searchReq.query, hits);
      rerankApplied = true;
    }

    // Build pipeline metadata
    const pipelineApplied: PipelineApplied = {
      searchMode,
      ...(nerEntities !== undefined && { nerEntities }),
      ...(rulesMatched !== undefined && { rulesMatched }),
      ...(rerankApplied && { rerankApplied }),
    };

    return NextResponse.json({
      hits,
      total: result.total,
      took: result.took,
      facets: result.facets,
      pipelineApplied,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
