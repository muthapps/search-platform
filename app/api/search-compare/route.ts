import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

const INDEX = "web-www-fideliscare-org";
const SEMANTIC_INDEX = "web-fideliscare-semantic";
const ELSER_ENDPOINT = ".elser-2-elastic";
const RERANK_MODEL = "cross-encoder__ms-marco-minilm-l-6-v2";
const RERANK_INFERENCE_ID = ".jina-reranker-v3"; // native rerank inference endpoint

const ALGORITHM_EXPLANATIONS = {
  keyword:
    "BM25 term frequency × inverse document frequency. Exact keyword matching. Penalizes rare terms.",
  semantic:
    "ELSER v2 sparse embedding. Understands synonyms, intent, and concept-level similarity without exact keyword match.",
  hybrid:
    "Reciprocal Rank Fusion (RRF) combining BM25 keyword + ELSER semantic. Best of both worlds.",
  reranked:
    "BM25 recall + MiniLM cross-encoder reranking. Cross-encoder scores each result against the full query context.",
};

interface SearchHit {
  _id: string;
  _score: number | null;
  _source?: {
    title?: string;
    url?: string;
    description?: string;
    domain?: string;
    body?: string;
    headings?: string | string[];
    language?: string;
    depth?: number;
    wordCount?: number;
    path?: string;
  };
  highlight?: Record<string, string[]>;
}

interface SearchResult {
  _id: string;
  _score: number | null;
  _source: {
    title?: string;
    url?: string;
    description?: string;
    domain?: string;
  };
  highlight?: Record<string, string[]>;
  rank: number;
  mode: string;
  rerankScore?: number;
  // Flat fields for UI Hit type
  title: string;
  domain: string;
  description: string;
  score: number;
  highlights: string[];
}

interface ModeResult {
  hits: SearchResult[];
  took?: number;
  total?: number;
  error?: string;
  status?: string;
  algorithm_explanation: string;
}

function formatHits(
  hits: SearchHit[],
  mode: string,
  startRank = 1
): SearchResult[] {
  return hits.map((h, i) => ({
    _id: h._id,
    _score: h._score,
    _source: {
      title: h._source?.title,
      url: h._source?.url,
      description: h._source?.description,
      domain: h._source?.domain,
    },
    // Flat fields expected by the UI Hit type
    rank: startRank + i,
    title: h._source?.title || h._source?.url || h._id,
    domain: h._source?.domain || '',
    description: h._source?.description || '',
    score: h._score ?? 0,
    highlights: h.highlight
      ? Object.values(h.highlight as Record<string, string[]>)
          .flat()
          .map((s: string) => s.replace(/<[^>]+>/g, ''))
          .slice(0, 2)
      : [],
    highlight: h.highlight,
    mode,
  }));
}

async function keywordSearch(
  query: string,
  size: number
): Promise<ModeResult> {
  const es = await getESClient();
  try {
    const response = await es.search({
      index: INDEX,
      size,
      query: {
        multi_match: {
          query,
          fields: ["title^3", "description^2", "headings^2", "body"],
        },
      },
      highlight: {
        fields: {
          title: {},
          description: {},
        },
      },
    });

    const hits = (response.hits.hits as SearchHit[]);
    return {
      hits: formatHits(hits, "keyword"),
      took: response.took,
      total:
        typeof response.hits.total === "number"
          ? response.hits.total
          : response.hits.total?.value ?? 0,
      algorithm_explanation: ALGORITHM_EXPLANATIONS.keyword,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      hits: [],
      error: msg,
      status: "error",
      algorithm_explanation: ALGORITHM_EXPLANATIONS.keyword,
    };
  }
}

async function semanticSearch(
  query: string,
  size: number
): Promise<ModeResult> {
  const es = await getESClient();

  // First, try semantic index with semantic query
  try {
    const response = await es.search({
      index: SEMANTIC_INDEX,
      size,
      query: {
        // @ts-expect-error semantic query type not in SDK typings yet
        semantic: {
          field: "body_semantic",
          query,
        },
      },
    });

    const hits = (response.hits.hits as SearchHit[]);
    return {
      hits: formatHits(hits, "semantic"),
      took: response.took,
      total:
        typeof response.hits.total === "number"
          ? response.hits.total
          : response.hits.total?.value ?? 0,
      algorithm_explanation: ALGORITHM_EXPLANATIONS.semantic,
    };
  } catch (semanticErr: unknown) {
    const semanticMsg =
      semanticErr instanceof Error ? semanticErr.message : String(semanticErr);

    // Check if index doesn't exist
    if (
      semanticMsg.includes("index_not_found") ||
      semanticMsg.includes("no such index") ||
      semanticMsg.includes("index_not_found_exception")
    ) {
      return {
        hits: [],
        error: `Semantic index '${SEMANTIC_INDEX}' does not exist yet. Create it with semantic_text mappings and ingest documents to enable semantic search.`,
        status: "not_ready",
        algorithm_explanation: ALGORITHM_EXPLANATIONS.semantic,
      };
    }

    // Try ELSER text_expansion fallback on the main index
    try {
      const inferResponse = await es.inference.inference({
        inference_id: ELSER_ENDPOINT,
        input: query,
        task_type: "sparse_embedding",
      });

      // Extract tokens from ELSER inference response
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const inferResult = inferResponse as any;
      const sparseEmbedding =
        inferResult?.sparse_embedding?.[0] ||
        inferResult?.results?.[0]?.sparse_embedding ||
        inferResult?.[0]?.sparse_embedding;

      if (!sparseEmbedding) {
        throw new Error("No sparse embedding returned from ELSER inference");
      }

      const response = await es.search({
        index: INDEX,
        size,
        query: {
          // @ts-expect-error text_expansion type may not be in SDK typings
          text_expansion: {
            "ml.tokens": {
              model_id: ELSER_ENDPOINT,
              model_text: query,
            },
          },
        },
      });

      const hits = (response.hits.hits as SearchHit[]);
      return {
        hits: formatHits(hits, "semantic"),
        took: response.took,
        total:
          typeof response.hits.total === "number"
            ? response.hits.total
            : response.hits.total?.value ?? 0,
        algorithm_explanation:
          ALGORITHM_EXPLANATIONS.semantic +
          " (Fallback: ELSER text_expansion on main index)",
      };
    } catch (elserErr: unknown) {
      const elserMsg =
        elserErr instanceof Error ? elserErr.message : String(elserErr);
      return {
        hits: [],
        error: `Semantic search unavailable. Semantic index error: ${semanticMsg}. ELSER fallback error: ${elserMsg}`,
        status: "not_ready",
        algorithm_explanation: ALGORITHM_EXPLANATIONS.semantic,
      };
    }
  }
}

async function hybridSearch(query: string, size: number): Promise<ModeResult> {
  const es = await getESClient();

  // Check if semantic index exists first
  try {
    await es.indices.exists({ index: SEMANTIC_INDEX });
  } catch {
    return {
      hits: [],
      error: `Semantic index '${SEMANTIC_INDEX}' does not exist yet. Hybrid search requires the semantic index. Create it and ingest documents to enable hybrid search.`,
      status: "not_ready",
      algorithm_explanation: ALGORITHM_EXPLANATIONS.hybrid,
    };
  }

  try {
    const response = await es.search({
      index: SEMANTIC_INDEX,
      size,
      // @ts-expect-error retriever API may not be fully typed in SDK
      retriever: {
        rrf: {
          retrievers: [
            {
              standard: {
                query: {
                  multi_match: {
                    query,
                    fields: ["title^3", "description^2", "headings^2", "body"],
                  },
                },
              },
            },
            {
              standard: {
                query: {
                  semantic: {
                    field: "body_semantic",
                    query,
                  },
                },
              },
            },
          ],
          rank_window_size: Math.max(size, 20),
          rank_constant: 60,
        },
      },
    });

    const hits = (response.hits.hits as SearchHit[]);
    return {
      hits: formatHits(hits, "hybrid"),
      took: response.took,
      total:
        typeof response.hits.total === "number"
          ? response.hits.total
          : response.hits.total?.value ?? 0,
      algorithm_explanation: ALGORITHM_EXPLANATIONS.hybrid,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);

    if (
      msg.includes("index_not_found") ||
      msg.includes("no such index") ||
      msg.includes("index_not_found_exception")
    ) {
      return {
        hits: [],
        error: `Semantic index '${SEMANTIC_INDEX}' does not exist yet. Hybrid search requires the semantic index.`,
        status: "not_ready",
        algorithm_explanation: ALGORITHM_EXPLANATIONS.hybrid,
      };
    }

    return {
      hits: [],
      error: msg,
      status: "error",
      algorithm_explanation: ALGORITHM_EXPLANATIONS.hybrid,
    };
  }
}

async function rerankedSearch(
  query: string,
  size: number
): Promise<ModeResult> {
  const es = await getESClient();

  // Step 1: keyword search to get top 20 candidates
  let candidateHits: SearchHit[] = [];
  let took = 0;
  let total = 0;

  try {
    const response = await es.search({
      index: INDEX,
      size: 20,
      query: {
        multi_match: {
          query,
          fields: ["title^3", "description^2", "headings^2", "body"],
        },
      },
    });

    candidateHits = response.hits.hits as SearchHit[];
    took = response.took ?? 0;
    total =
      typeof response.hits.total === "number"
        ? response.hits.total
        : response.hits.total?.value ?? 0;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      hits: [],
      error: `Keyword recall phase failed: ${msg}`,
      status: "error",
      algorithm_explanation: ALGORITHM_EXPLANATIONS.reranked,
    };
  }

  if (candidateHits.length === 0) {
    return {
      hits: [],
      took,
      total,
      algorithm_explanation: ALGORITHM_EXPLANATIONS.reranked,
    };
  }

  // Step 2: rerank using Jina reranker inference endpoint
  try {
    const passages = candidateHits.map((h) =>
      (h._source?.title || "") + ". " + (h._source?.description || "")
    );
    const rerankResponse = await es.inference.inference({
      inference_id: RERANK_INFERENCE_ID,
      task_type: "rerank",
      input: passages,
      query,
    } as Record<string, unknown>);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rerankResults = ((rerankResponse as any).rerank || []) as Array<{
      index: number;
      score: number;
      text?: string;
    }>;

    // Sort by reranker score and map back to original hits
    const rerankedHits = rerankResults
      .sort((a, b) => b.score - a.score)
      .slice(0, size)
      .map((r) => ({ hit: candidateHits[r.index] ?? candidateHits[0], rerankScore: r.score }));

    const results: SearchResult[] = rerankedHits.map(
      ({ hit, rerankScore }, i) => ({
        _id: hit._id,
        _score: hit._score,
        _source: {
          title: hit._source?.title,
          url: hit._source?.url,
          description: hit._source?.description,
          domain: hit._source?.domain,
        },
        highlight: hit.highlight,
        rank: i + 1,
        mode: "reranked",
        rerankScore,
        title: hit._source?.title || hit._source?.url || hit._id,
        domain: hit._source?.domain || '',
        description: hit._source?.description || '',
        score: rerankScore,
        highlights: [],
      })
    );

    return {
      hits: results,
      took,
      total,
      algorithm_explanation: ALGORITHM_EXPLANATIONS.reranked,
    };
  } catch (rerankerErr: unknown) {
    const rerankerMsg =
      rerankerErr instanceof Error
        ? rerankerErr.message
        : String(rerankerErr);

    // Fallback to keyword results if reranker fails
    return {
      hits: formatHits(candidateHits.slice(0, size), "reranked"),
      took,
      total,
      error: `Reranker failed (${rerankerMsg}), showing keyword results instead.`,
      status: "fallback",
      algorithm_explanation:
        ALGORITHM_EXPLANATIONS.reranked +
        " (Fallback to keyword — reranker unavailable)",
    };
  }
}

export async function POST(req: NextRequest) {
  let body: { query?: string; index?: string; size?: number };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { query, size = 10 } = body;

  if (!query || typeof query !== "string" || query.trim() === "") {
    return NextResponse.json(
      { error: "query is required and must be a non-empty string" },
      { status: 400 }
    );
  }

  const trimmedQuery = query.trim();
  const clampedSize = Math.max(1, Math.min(size, 50));

  const [keyword, semantic, hybrid, reranked] = await Promise.all([
    keywordSearch(trimmedQuery, clampedSize),
    semanticSearch(trimmedQuery, clampedSize),
    hybridSearch(trimmedQuery, clampedSize),
    rerankedSearch(trimmedQuery, clampedSize),
  ]);

  return NextResponse.json({
    query: trimmedQuery,
    keyword,
    semantic,
    hybrid,
    reranked,
  });
}
