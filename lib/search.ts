import { getESClient, INDICES } from "./elasticsearch";
import type {
  SearchRequest,
  SearchResponse,
  SearchHit,
  FacetResult,
  IndexSchema,
  QueryLog,
  BusinessRule,
} from "@/types";

export type SearchMode = "keyword" | "semantic" | "hybrid" | "reranked";

export async function rerankResults(
  hits: SearchHit[],
  query: string,
  modelId = "cross-encoder__ms-marco-minilm-l-6-v2"
): Promise<SearchHit[]> {
  if (hits.length === 0) return hits;

  const es = getESClient();
  const docs = hits.map((h) => ({
    text_field:
      String(h.source?.title ?? "") + ". " + String(h.source?.description ?? ""),
  }));

  const result = await es.ml.inferTrainedModel({
    model_id: modelId,
    docs,
    inference_config: {
      text_similarity: { span_context: query },
    } as Record<string, unknown>,
  });

  const inferenceResults = result.inference_results as Array<{
    predicted_value: number;
  }>;

  const reranked = hits.map((hit, i) => ({
    ...hit,
    _rerank_score: inferenceResults[i]?.predicted_value ?? 0,
  }));

  reranked.sort((a, b) => (b._rerank_score ?? 0) - (a._rerank_score ?? 0));

  return reranked;
}

export async function executeSearch(
  req: SearchRequest,
  schema: IndexSchema
): Promise<SearchResponse> {
  const es = getESClient();
  const start = Date.now();

  // Handle reranked mode: run keyword search with larger size, then rerank
  if (req.searchMode === "reranked" && req.query && req.query !== "*") {
    const keywordReq: SearchRequest = { ...req, searchMode: "keyword", hitsPerPage: 20, page: 1 };
    const keywordResponse = await executeSearch(keywordReq, schema);
    const reranked = await rerankResults(keywordResponse.hits, req.query);
    const top10 = reranked.slice(0, 10);
    const took = Date.now() - start;
    logQuery({
      query: req.query,
      resultCount: top10.length,
      took,
      searchMode: req.searchMode,
      timestamp: new Date().toISOString(),
      schemaId: req.schemaId,
    }).catch(() => {});
    return {
      hits: top10,
      total: keywordResponse.total,
      took,
      facets: keywordResponse.facets,
      query: req.query,
      searchMode: req.searchMode,
    };
  }

  const searchableFields = schema.fields
    .filter((f) => f.searchable && ["text", "keyword"].includes(f.type))
    .map((f) => (f.boost && f.boost !== 1 ? `${f.name}^${f.boost}` : f.name));

  const semanticFields = schema.fields
    .filter((f) => f.searchable && f.type === "semantic_text")
    .map((f) => f.name);

  const filterableFields = schema.fields.filter((f) => f.filterable);
  const highlightFields = schema.fields
    .filter((f) => f.searchable && f.type === "text")
    .slice(0, 5);

  // Build main query
  let mainQuery: Record<string, unknown>;
  if (!req.query || req.query === "*") {
    mainQuery = { match_all: {} };
  } else if (req.searchMode === "keyword") {
    mainQuery = {
      multi_match: {
        query: req.query,
        fields: searchableFields.length ? searchableFields : ["*"],
        type: "best_fields",
        fuzziness: "AUTO",
      },
    };
  } else if (req.searchMode === "semantic") {
    if (semanticFields.length > 0) {
      mainQuery = {
        semantic: { field: semanticFields[0], query: req.query },
      };
    } else {
      // Index has no semantic_text fields — fall back to keyword search with a note
      const keywordFallback = await executeSearch(
        { ...req, searchMode: "keyword" },
        schema
      );
      return {
        ...keywordFallback,
        searchMode: "semantic",
        _semanticFallback: true,
      } as SearchResponse & { _semanticFallback?: boolean };
    }
  } else {
    // hybrid: combine keyword + semantic
    const should: unknown[] = [];
    if (searchableFields.length) {
      should.push({
        multi_match: {
          query: req.query,
          fields: searchableFields,
          type: "best_fields",
          boost: 0.5,
        },
      });
    }
    if (semanticFields.length) {
      should.push({
        semantic: { field: semanticFields[0], query: req.query, boost: 0.5 },
      });
    }
    mainQuery = should.length > 1 ? { bool: { should } } : { match_all: {} };
  }

  // Build filters
  const filterClauses: unknown[] = [];
  for (const [field, value] of Object.entries(req.filters)) {
    if (!value || (Array.isArray(value) && value.length === 0)) continue;
    const fieldDef = filterableFields.find((f) => f.name === field);
    if (!fieldDef) continue;

    if (Array.isArray(value)) {
      filterClauses.push({ terms: { [field]: value } });
    } else if (typeof value === "object" && ("gte" in value || "lte" in value)) {
      filterClauses.push({ range: { [field]: value } });
    } else {
      filterClauses.push({ term: { [field]: value } });
    }
  }

  // Fetch active business rules for this schema
  let rules: BusinessRule[] = [];
  try {
    const es2 = getESClient();
    const ruleIndex = INDICES.rules;
    const ruleExists = await es2.indices.exists({ index: ruleIndex });
    if (ruleExists) {
      const ruleRes = await es2.search({
        index: ruleIndex,
        size: 50,
        query: { bool: { filter: [{ term: { schemaId: schema.id ?? schema.indexName } }, { term: { enabled: true } }] } },
        sort: [{ priority: { order: "desc" } }],
      });
      rules = ruleRes.hits.hits.map(h => h._source as BusinessRule);
    }
  } catch { /* rules are optional */ }

  // Apply rule filters (always-on filter rules)
  for (const rule of rules) {
    if (rule.action === "filter") {
      filterClauses.push({ term: { [String(rule.actionValue)]: false } });
    }
  }

  let query: Record<string, unknown> =
    filterClauses.length > 0
      ? { bool: { must: mainQuery, filter: filterClauses } }
      : mainQuery;

  // Apply boost / demote rules via function_score
  const boostRules = rules.filter(r => (r.action === "boost" || r.action === "demote") && r.enabled);
  if (boostRules.length > 0 && req.query) {
    const functions = boostRules
      .filter(r => {
        if (r.trigger === "always") return true;
        if (r.trigger === "query_match" && r.triggerValue) {
          return req.query.toLowerCase().includes(r.triggerValue.toLowerCase());
        }
        return false;
      })
      .map(r => ({
        filter: r.trigger === "always" ? { match_all: {} } : { match_all: {} },
        weight: r.action === "boost" ? parseFloat(String(r.actionValue)) : 1 / parseFloat(String(r.actionValue)),
      }));
    if (functions.length > 0) {
      query = { function_score: { query, functions, boost_mode: "multiply", score_mode: "sum" } };
    }
  }

  // Apply bury rules
  const buryRules = rules.filter(r => r.action === "bury" && r.enabled);
  if (buryRules.length > 0 && req.query) {
    const buryIds = buryRules
      .filter(r => r.trigger === "always" || (r.trigger === "query_match" && r.triggerValue && req.query.toLowerCase().includes(r.triggerValue.toLowerCase())))
      .map(r => String(r.actionValue));
    if (buryIds.length > 0) {
      query = { bool: { must: query, should: buryIds.map(id => ({ bool: { must_not: [{ term: { _id: id } }] } })) } };
    }
  }

  // Apply pin rules (pinned query wraps the main query)
  const pinRules = rules.filter(r => r.action === "pin" && r.enabled);
  if (pinRules.length > 0 && req.query) {
    const pinnedIds = pinRules
      .filter(r => r.trigger === "always" || (r.trigger === "query_match" && r.triggerValue && req.query.toLowerCase().includes(r.triggerValue.toLowerCase())))
      .map(r => String(r.actionValue));
    if (pinnedIds.length > 0) {
      query = { pinned: { ids: pinnedIds, organic: query } };
    }
  }

  // Build aggregations for facets
  const facetFields = schema.fields.filter((f) => f.filterable);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const aggs: Record<string, any> = {};
  for (const field of facetFields) {
    if (field.type === "keyword") {
      aggs[field.name] = { terms: { field: field.name, size: 20 } };
    } else if (field.type === "float" || field.type === "integer") {
      aggs[field.name] = {
        stats: { field: field.name },
      };
    }
  }

  // Build highlight
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const highlight: Record<string, any> = {};
  for (const f of highlightFields) {
    highlight[f.name] = {};
  }

  const from = (req.page - 1) * req.hitsPerPage;

  const response = await es.search({
    index: schema.indexName,
    from,
    size: req.hitsPerPage,
    query,
    aggs,
    highlight: Object.keys(highlight).length
      ? { fields: highlight, pre_tags: ["<mark>"], post_tags: ["</mark>"] }
      : undefined,
    sort:
      req.sort && req.sort.field !== "_score"
        ? [{ [req.sort.field]: { order: req.sort.order } }]
        : undefined,
  });

  const took = Date.now() - start;

  const hits: SearchHit[] = (response.hits.hits as Array<{
    _id: string;
    _score?: number | null;
    _source?: Record<string, unknown>;
    highlight?: Record<string, string[]>;
  }>).map((h) => ({
    id: h._id,
    score: h._score ?? 0,
    source: h._source ?? {},
    highlight: h.highlight,
  }));

  const facets: FacetResult[] = facetFields
    .filter((f) => f.type === "keyword")
    .map((f) => {
      const agg = response.aggregations?.[f.name] as
        | { buckets: Array<{ key: string; doc_count: number }> }
        | undefined;
      return {
        field: f.name,
        label: f.label,
        type: "terms" as const,
        buckets: (agg?.buckets ?? []).map((b) => ({
          key: String(b.key),
          count: b.doc_count,
        })),
      };
    })
    .filter((f) => f.buckets.length > 0);

  const total =
    typeof response.hits.total === "object"
      ? response.hits.total.value
      : (response.hits.total ?? 0);

  // Log the query asynchronously (fire and forget)
  logQuery({
    query: req.query,
    resultCount: total,
    took,
    searchMode: req.searchMode,
    timestamp: new Date().toISOString(),
    schemaId: req.schemaId,
  }).catch(() => {});

  return { hits, total, took, facets, query: req.query, searchMode: req.searchMode };
}

async function logQuery(log: QueryLog): Promise<void> {
  try {
    const es = getESClient();
    await es.index({ index: INDICES.queryLogs, document: log });
  } catch {
    // Non-critical — never block search
  }
}
