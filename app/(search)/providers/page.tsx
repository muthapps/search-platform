"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import {
  Search, ChevronDown, ChevronUp, SlidersHorizontal,
  X, Loader2, FileText, Activity, Info, FlaskConical,
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { IndexPicker } from "@/components/search/IndexPicker";
import { cn, formatNumber } from "@/lib/utils";
import type { SearchResponse, SearchHit, FacetResult, SearchMode } from "@/types";

const SEMANTIC_INDEX = "fideliscare-semantic";

const SEARCH_MODES: { value: SearchMode; label: string; description: string }[] = [
  { value: "keyword",  label: "Keyword",  description: "BM25 full-text" },
  { value: "semantic", label: "Semantic", description: "AI-powered" },
  { value: "hybrid",   label: "Hybrid",   description: "Best of both" },
  { value: "reranked", label: "Reranked", description: "Cross-encoder precision" },
];

// ---------- Pipeline Trace types ----------
interface PipelineTrace {
  nerEntities?: { text: string; label: string }[];
  rulesMatched?: { id: string; description: string; fired: boolean }[];
  queryRewritten?: boolean;
  rewrittenQuery?: string;
  searchModeActive?: string;
  searchModeReason?: string;
}

interface PipelineResponse extends SearchResponse {
  trace?: PipelineTrace;
}

// ---------- Explain slide-over ----------
function ExplainPanel({
  docId,
  indexName,
  query,
  onClose,
}: {
  docId: string;
  indexName: string;
  query: string;
  onClose: () => void;
}) {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ indexName, docId, query }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.statusText)))
      .then(setData)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [docId, indexName, query]);

  return (
    <>
      {/* backdrop */}
      <div
        className="fixed inset-0 bg-black/30 z-40"
        onClick={onClose}
      />
      {/* panel */}
      <div className="fixed right-0 top-0 h-full w-[420px] bg-white border-l shadow-xl z-50 flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <span className="font-semibold text-sm">Explain — {docId}</span>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading && (
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading explain…
            </div>
          )}
          {error && <p className="text-sm text-red-600">Error: {error}</p>}
          {data && (
            <pre className="text-xs font-mono whitespace-pre-wrap break-words text-gray-700 bg-gray-50 rounded p-3">
              {JSON.stringify(data, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </>
  );
}

// ---------- Pipeline Trace panel ----------
function PipelineTracePanel({ trace }: { trace: PipelineTrace }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="border rounded-lg bg-amber-50 border-amber-200 mt-2 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 transition-colors"
      >
        <Activity className="w-3.5 h-3.5 shrink-0" />
        <span>Pipeline Trace</span>
        {!open && (
          <span className="text-amber-600 font-normal ml-1">
            {trace.searchModeActive ? `mode: ${trace.searchModeActive}` : ""}
            {trace.nerEntities && trace.nerEntities.length > 0
              ? ` · ${trace.nerEntities.length} entities`
              : ""}
            {trace.queryRewritten ? " · rewritten" : ""}
          </span>
        )}
        <span className="ml-auto">{open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-3 text-xs">
          {/* NER entities */}
          <div>
            <p className="font-semibold text-amber-900 mb-1">NER Entities</p>
            {trace.nerEntities && trace.nerEntities.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {trace.nerEntities.map((e, i) => (
                  <span
                    key={i}
                    className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 font-mono"
                  >
                    {e.text}
                    <span className="ml-1 text-amber-600 text-[10px]">{e.label}</span>
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-muted-foreground">None extracted</span>
            )}
          </div>

          {/* Rules */}
          <div>
            <p className="font-semibold text-amber-900 mb-1">Rules</p>
            {trace.rulesMatched && trace.rulesMatched.length > 0 ? (
              <div className="space-y-0.5">
                {trace.rulesMatched.map((r) => (
                  <div key={r.id} className="flex items-center gap-2">
                    <span
                      className={cn(
                        "w-2 h-2 rounded-full shrink-0",
                        r.fired ? "bg-green-500" : "bg-gray-300"
                      )}
                    />
                    <span className="font-mono text-amber-800">{r.id}</span>
                    <span className="text-muted-foreground">{r.description}</span>
                    {r.fired && (
                      <Badge className="text-[10px] h-4 px-1 bg-green-100 text-green-800 border-green-200">
                        fired
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <span className="text-muted-foreground">No rules matched</span>
            )}
          </div>

          {/* Query rewrite */}
          <div>
            <p className="font-semibold text-amber-900 mb-1">Query Rewrite</p>
            {trace.queryRewritten ? (
              <div className="flex items-center gap-2">
                <span className="bg-green-100 text-green-800 px-2 py-0.5 rounded">rewritten</span>
                {trace.rewrittenQuery && (
                  <span className="font-mono text-amber-800">&ldquo;{trace.rewrittenQuery}&rdquo;</span>
                )}
              </div>
            ) : (
              <span className="text-muted-foreground">No rewrite applied</span>
            )}
          </div>

          {/* Search mode */}
          <div>
            <p className="font-semibold text-amber-900 mb-1">Active Search Mode</p>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-amber-800 border-amber-400">
                {trace.searchModeActive ?? "—"}
              </Badge>
              {trace.searchModeReason && (
                <span className="text-muted-foreground">{trace.searchModeReason}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Generic hit card ----------
function GenericHitCard({
  hit,
  onExplain,
}: {
  hit: SearchHit;
  onExplain: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const source = hit.source as Record<string, unknown>;

  const title =
    (source.title as string) ??
    (source.name as string) ??
    (source.fullName as string) ??
    (source.url as string) ??
    hit.id;

  const snippetRaw =
    Object.values(hit.highlight ?? {}).flat()[0] ??
    (source.description as string) ??
    (source.body as string) ??
    (source.content as string) ??
    "";

  const snippet = snippetRaw.slice(0, 300);

  const previewFields = Object.entries(source)
    .filter(([k, v]) =>
      k !== "title" && k !== "name" && k !== "fullName" &&
      k !== "body" && k !== "content" && k !== "description" &&
      typeof v !== "object" && String(v).length < 120
    )
    .slice(0, 6);

  const longFields = Object.entries(source)
    .filter(([, v]) => typeof v === "string" && (v as string).length >= 120)
    .slice(0, 3);

  return (
    <div className="bg-white rounded-lg border p-4 hover:shadow-sm transition-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3
            className="font-semibold text-gray-900 text-sm leading-snug"
            dangerouslySetInnerHTML={{ __html: title }}
          />
          {Boolean(source.url) && (
            <a
              href={source.url as string}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-blue-600 hover:underline truncate block mt-0.5"
            >
              {source.url as string}
            </a>
          )}
          {snippet && (
            <p
              className="mt-1.5 text-sm text-muted-foreground line-clamp-2"
              dangerouslySetInnerHTML={{ __html: snippet }}
            />
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 mt-0.5">
          <button
            onClick={() => onExplain(hit.id)}
            className="text-[10px] px-1.5 py-0.5 rounded border border-muted text-muted-foreground hover:border-primary hover:text-primary transition-colors flex items-center gap-1"
            title="Explain scoring"
          >
            <FlaskConical className="w-2.5 h-2.5" />
            Explain
          </button>
          <span className="text-xs text-muted-foreground font-mono">
            {hit.score.toFixed(3)}
          </span>
        </div>
      </div>

      {previewFields.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
          {previewFields.map(([k, v]) => (
            <span key={k} className="text-xs text-muted-foreground">
              <span className="text-gray-500">{k}:</span>{" "}
              <span className="text-gray-700">{String(v)}</span>
            </span>
          ))}
        </div>
      )}

      {longFields.length > 0 && (
        <div className="mt-2">
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            {expanded ? "Show less" : "Show full content"}
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          {expanded && (
            <div className="mt-2 space-y-2">
              {longFields.map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs font-medium text-muted-foreground mb-0.5">{k}</p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{String(v)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Facet panel ----------
function FacetPanel({
  facets,
  filters,
  onFilter,
}: {
  facets: FacetResult[];
  filters: Record<string, string[]>;
  onFilter: (field: string, value: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  if (facets.length === 0) return null;

  return (
    <aside className="w-52 shrink-0 space-y-2">
      {facets.map((facet) => {
        const isCollapsed = collapsed.has(facet.field);
        const selected = filters[facet.field] ?? [];
        return (
          <div key={facet.field} className="bg-white rounded-lg border overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-3 py-2 text-sm font-medium hover:bg-muted/30"
              onClick={() =>
                setCollapsed((prev) => {
                  const next = new Set(prev);
                  isCollapsed ? next.delete(facet.field) : next.add(facet.field);
                  return next;
                })
              }
            >
              <span className="truncate">{facet.label}</span>
              {isCollapsed
                ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                : <ChevronUp className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
            </button>
            {!isCollapsed && (
              <div className="px-3 pb-2 space-y-1 max-h-48 overflow-y-auto">
                {facet.buckets.map((b) => (
                  <label key={b.key} className="flex items-center justify-between gap-2 cursor-pointer group">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selected.includes(b.key)}
                        onChange={() => onFilter(facet.field, b.key)}
                        className="rounded shrink-0"
                      />
                      <span className="text-sm truncate">{b.key}</span>
                    </div>
                    <span className="text-xs text-muted-foreground shrink-0">{b.count}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}

import { Suspense } from "react";

function ProvidersPageInner() {
  const searchParams = useSearchParams();
  const [indexName, setIndexName] = useState(() => searchParams.get("index") ?? "healthcare-providers");
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMode>("keyword");
  const [result, setResult] = useState<PipelineResponse | null>(null);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [showModes, setShowModes] = useState(false);
  const [pipelineEnabled, setPipelineEnabled] = useState(false);
  const [explainDocId, setExplainDocId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync index from URL param
  useEffect(() => {
    const idx = searchParams.get("index");
    if (idx) setIndexName(idx);
  }, [searchParams]);

  const isSemanticMode = searchMode === "semantic" || searchMode === "hybrid";
  const showSemanticAlert = isSemanticMode && indexName !== SEMANTIC_INDEX;

  const search = useCallback(
    async (
      q: string,
      f: Record<string, string[]>,
      p: number,
      mode: SearchMode,
      idx: string,
      usePipeline: boolean,
    ) => {
      if (!idx) return;
      setLoading(true);
      try {
        const endpoint = usePipeline ? "/api/pipeline-run" : "/api/search";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            indexName: idx,
            query: q || "*",
            filters: f,
            page: p,
            hitsPerPage: 10,
            searchMode: mode,
          }),
        });
        if (res.ok) setResult(await res.json());
      } finally {
        setLoading(false);
      }
    },
    []
  );

  function handleSearch(e?: React.FormEvent) {
    e?.preventDefault();
    setPage(1);
    setFilters({});
    search(query, {}, 1, searchMode, indexName, pipelineEnabled);
  }

  function handleIndexChange(idx: string) {
    setIndexName(idx);
    setResult(null);
    setFilters({});
    setQuery("");
    setPage(1);
  }

  function handleFilter(field: string, value: string) {
    setFilters((prev) => {
      const vals = prev[field] ?? [];
      const next = vals.includes(value) ? vals.filter((v) => v !== value) : [...vals, value];
      const updated = { ...prev, [field]: next };
      if (!next.length) delete updated[field];
      setPage(1);
      search(query || "*", updated, 1, searchMode, indexName, pipelineEnabled);
      return updated;
    });
  }

  function clearFilters() {
    setFilters({});
    search(query || "*", {}, 1, searchMode, indexName, pipelineEnabled);
  }

  const activeFilterCount = Object.values(filters).flat().length;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Search"
        description="Search any Elasticsearch index"
        breadcrumbs={[{ label: "Search" }]}
      />

      {/* Search bar */}
      <div className="border-b bg-white px-6 py-3 space-y-2">
        <div className="flex items-center gap-3">
          <IndexPicker value={indexName} onChange={handleIndexChange} />

          <form onSubmit={handleSearch} className="flex items-center gap-2 flex-1">
            <div className="relative flex-1 max-w-2xl">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${indexName || "…"}`}
                className="pl-9 h-9"
              />
            </div>

            {/* Search mode picker */}
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => setShowModes(!showModes)}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {SEARCH_MODES.find((m) => m.value === searchMode)?.label}
                <ChevronDown className="w-3 h-3 text-muted-foreground" />
              </Button>
              {showModes && (
                <div className="absolute top-full mt-1 right-0 bg-white border rounded-lg shadow-md z-10 w-48 p-1">
                  {SEARCH_MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-md text-sm transition-colors",
                        searchMode === m.value
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-accent"
                      )}
                      onClick={() => { setSearchMode(m.value); setShowModes(false); }}
                    >
                      <div className="font-medium">{m.label}</div>
                      <div className={cn(
                        "text-xs",
                        searchMode === m.value ? "text-primary-foreground/70" : "text-muted-foreground"
                      )}>
                        {m.description}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Pipeline toggle */}
            <Button
              type="button"
              variant={pipelineEnabled ? "default" : "outline"}
              size="sm"
              className={cn("h-9 gap-1.5", pipelineEnabled && "bg-amber-600 hover:bg-amber-700 border-amber-600")}
              onClick={() => setPipelineEnabled((v) => !v)}
              title={pipelineEnabled ? "Pipeline enabled — click to disable" : "Enable pipeline trace"}
            >
              <Activity className="w-3.5 h-3.5" />
              {pipelineEnabled ? "Pipeline On" : "Show Pipeline"}
            </Button>

            <Button type="submit" size="sm" className="h-9">Search</Button>
          </form>
        </div>

        {/* Semantic alert */}
        {showSemanticAlert && (
          <div className="flex items-center gap-2 text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-3 py-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" />
            Semantic fields not detected on this index — using keyword fallback
          </div>
        )}

        {/* Pipeline trace (when last result has trace data) */}
        {pipelineEnabled && result?.trace && (
          <PipelineTracePanel trace={result.trace} />
        )}

        {activeFilterCount > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Filters:</span>
            {Object.entries(filters).flatMap(([field, vals]) =>
              vals.map((v) => (
                <button
                  key={`${field}:${v}`}
                  onClick={() => handleFilter(field, v)}
                  className="flex items-center gap-1 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full hover:bg-primary/20"
                >
                  {field}: {v} <X className="w-2.5 h-2.5" />
                </button>
              ))
            )}
            <button onClick={clearFilters} className="text-xs text-muted-foreground hover:text-foreground">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto">
        {!result ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-12">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 flex items-center justify-center mb-4">
              <Search className="w-8 h-8 text-blue-400" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 mb-1">
              {indexName ? `Ready to search ${indexName}` : "Select an index to begin"}
            </h2>
            <p className="text-muted-foreground text-sm max-w-xs">
              {indexName
                ? "Enter a query above or leave it blank to browse all documents."
                : "Use the index picker above to choose which Elasticsearch index to search."}
            </p>
            {indexName && (
              <button
                onClick={() => search("*", {}, 1, searchMode, indexName, pipelineEnabled)}
                className="mt-4 text-sm bg-blue-50 text-blue-700 px-4 py-1.5 rounded-full hover:bg-blue-100 transition-colors"
              >
                Browse all documents →
              </button>
            )}
          </div>
        ) : (
          <div className="flex gap-5 p-5 max-w-6xl">
            <FacetPanel facets={result.facets} filters={filters} onFilter={handleFilter} />

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-4">
                {loading
                  ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  : <FileText className="w-4 h-4 text-muted-foreground" />}
                <span className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{formatNumber(result.total)}</span>{" "}
                  results
                  {result.query !== "*" && (
                    <> for &ldquo;<span className="font-medium">{result.query}</span>&rdquo;</>
                  )}
                </span>
                <span className="text-xs text-muted-foreground">· {result.took}ms</span>
                <Badge variant="outline" className="text-xs">{result.searchMode}</Badge>
                {pipelineEnabled && (
                  <Badge className="text-xs bg-amber-100 text-amber-800 border-amber-300 hover:bg-amber-100">
                    pipeline
                  </Badge>
                )}
              </div>

              {result.hits.length === 0 ? (
                <div className="text-center py-16 text-muted-foreground">
                  <p className="font-medium">No results found</p>
                  <p className="text-sm mt-1">Try a different query or clear your filters</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {result.hits.map((hit) => (
                    <GenericHitCard
                      key={hit.id}
                      hit={hit}
                      onExplain={setExplainDocId}
                    />
                  ))}
                </div>
              )}

              {result.total > 10 && (
                <div className="flex items-center justify-center gap-2 mt-6">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page === 1}
                    onClick={() => {
                      const p = page - 1;
                      setPage(p);
                      search(query || "*", filters, p, searchMode, indexName, pipelineEnabled);
                    }}
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {page} of {Math.ceil(result.total / 10)}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= Math.ceil(result.total / 10)}
                    onClick={() => {
                      const p = page + 1;
                      setPage(p);
                      search(query || "*", filters, p, searchMode, indexName, pipelineEnabled);
                    }}
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Explain slide-over */}
      {explainDocId && (
        <ExplainPanel
          docId={explainDocId}
          indexName={indexName}
          query={query || "*"}
          onClose={() => setExplainDocId(null)}
        />
      )}
    </div>
  );
}

export default function ProvidersPage() {
  return (
    <Suspense>
      <ProvidersPageInner />
    </Suspense>
  );
}
