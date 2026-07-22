"use client";

import { useState, useEffect } from "react";
import {
  BookOpen,
  BarChart2,
  Info,
  ChevronDown,
  ChevronUp,
  Search,
  AlertCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/AppShell";

// ─── Types ────────────────────────────────────────────────────────────────────

interface SearchHit {
  rank: number;
  title: string;
  domain: string;
  description: string;
  score: number;
  highlights?: string[];
  _id?: string;
  url?: string;
  rerankScore?: number;
}

interface TermScore {
  term: string;
  field: string;
  tf: number;
  idf: number;
  score: number;
}

interface FieldExplanation {
  field: string;
  score: number;
  terms: { term: string; score: number; tf: number; idf: number }[];
}

interface ExplanationData {
  totalScore: number;
  fields: FieldExplanation[];
}

// ─── Constants ────────────────────────────────────────────────────────────────

const FIELD_COLORS: Record<string, string> = {
  title: "#8b5cf6",
  description: "#3b82f6",
  headings: "#14b8a6",
  body: "#6b7280",
};

const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  headings: "Headings",
  body: "Body",
};

const DEFAULT_QUERY = "medicaid renewal new york";
const DEFAULT_INDEX = "web-www-fideliscare-org";
const DEFAULT_MODE = "keyword";

const INDICES = [
  "web-www-fideliscare-org",
  "web-fideliscare-semantic",
  "web-www-wellcare-com",
];

const MODES = [
  { value: "keyword", label: "Keyword (BM25)" },
  { value: "semantic", label: "ELSER Semantic" },
  { value: "hybrid", label: "Hybrid RRF" },
  { value: "reranked", label: "Reranked" },
];

// Modes whose explain panel shows BM25 as "keyword component"
const NON_KEYWORD_MODES = new Set(["semantic", "hybrid", "reranked"]);

// ─── Score Bar ────────────────────────────────────────────────────────────────

function ScoreBar({ score, maxScore }: { score: number; maxScore: number }) {
  const pct = maxScore > 0 ? Math.min((score / maxScore) * 100, 100) : 0;
  return (
    <div className="w-24 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
      <div
        className="h-full bg-violet-500 rounded-full transition-all"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ─── Stacked Field Bar ────────────────────────────────────────────────────────

function StackedFieldBar({ fields }: { fields: FieldExplanation[] }) {
  const total = fields.reduce((s, f) => s + f.score, 0);
  if (total === 0) return null;

  return (
    <div className="space-y-2">
      {/* Stacked bar */}
      <div className="flex h-5 rounded overflow-hidden w-full">
        {fields
          .filter((f) => f.score > 0)
          .map((f) => {
            const pct = (f.score / total) * 100;
            const color = FIELD_COLORS[f.field] ?? "#9ca3af";
            return (
              <div
                key={f.field}
                title={`${FIELD_LABELS[f.field] ?? f.field}: ${f.score.toFixed(2)}`}
                style={{ width: `${pct}%`, backgroundColor: color }}
              />
            );
          })}
      </div>
      {/* Legend */}
      <div className="flex flex-wrap gap-3">
        {fields
          .filter((f) => f.score > 0)
          .map((f) => {
            const pct = ((f.score / total) * 100).toFixed(1);
            const color = FIELD_COLORS[f.field] ?? "#9ca3af";
            return (
              <div key={f.field} className="flex items-center gap-1.5 text-xs">
                <span
                  className="w-3 h-3 rounded-sm inline-block"
                  style={{ backgroundColor: color }}
                />
                <span className="text-gray-600 dark:text-gray-400">
                  {FIELD_LABELS[f.field] ?? f.field}
                </span>
                <span className="font-mono text-gray-500 dark:text-gray-500">
                  {f.score.toFixed(2)} ({pct}%)
                </span>
              </div>
            );
          })}
      </div>
    </div>
  );
}

// ─── BM25 Formula ─────────────────────────────────────────────────────────────

function BM25Section() {
  const [open, setOpen] = useState(false);
  const [k1, setK1] = useState(1.2);
  const [b, setB] = useState(0.75);

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
      <button
        className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-750 transition-colors text-sm font-medium text-gray-700 dark:text-gray-300"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-violet-500" />
          BM25 Explained
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4 text-gray-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-gray-400" />
        )}
      </button>

      {open && (
        <div className="px-4 py-4 space-y-4 text-sm">
          {/* Formula */}
          <div className="bg-gray-900 dark:bg-gray-950 text-green-400 font-mono text-xs rounded-lg p-4 overflow-x-auto">
            <div className="text-gray-400 mb-2">{"// BM25 ranking formula"}</div>
            <div>BM25(q,d) = Σ IDF(q<sub>i</sub>) × TF(q<sub>i</sub>,d) × (k1+1)</div>
            <div className="pl-16">/ (TF(q<sub>i</sub>,d) + k1 × (1 - b + b × |d| / avgdl))</div>
          </div>

          {/* Terms */}
          <div className="grid grid-cols-2 gap-3 text-xs text-gray-600 dark:text-gray-400">
            <div>
              <span className="font-semibold text-gray-800 dark:text-gray-200">IDF(qi)</span>
              {" "}— Inverse Document Frequency: how rare the term is across all docs
            </div>
            <div>
              <span className="font-semibold text-gray-800 dark:text-gray-200">TF(qi,d)</span>
              {" "}— Term Frequency: how often the term appears in this document
            </div>
            <div>
              <span className="font-semibold text-gray-800 dark:text-gray-200">|d|</span>
              {" "}— Length of document in tokens
            </div>
            <div>
              <span className="font-semibold text-gray-800 dark:text-gray-200">avgdl</span>
              {" "}— Average document length across the index
            </div>
          </div>

          {/* Sliders */}
          <div className="space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 w-16">
                k1 = {k1.toFixed(2)}
              </label>
              <input
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={k1}
                onChange={(e) => setK1(parseFloat(e.target.value))}
                className="flex-1 accent-violet-500"
              />
              <span className="text-xs text-gray-500 w-48">
                Controls term frequency saturation
              </span>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300 w-16">
                b = {b.toFixed(2)}
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={b}
                onChange={(e) => setB(parseFloat(e.target.value))}
                className="flex-1 accent-violet-500"
              />
              <span className="text-xs text-gray-500 w-48">
                Controls document length normalization (0 = off, 1 = full)
              </span>
            </div>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-500 italic">
            Elasticsearch defaults: k1=1.2, b=0.75
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Right Panel ──────────────────────────────────────────────────────────────

interface RightPanelProps {
  hit: SearchHit | null;
  rank: number;
  explanation: ExplanationData | null;
  loading: boolean;
  error: string | null;
  mode: string;
}

function RightPanel({ hit, rank, explanation, loading, error, mode }: RightPanelProps) {
  if (!hit) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-gray-400 dark:text-gray-600 gap-3">
        <BarChart2 className="w-12 h-12 opacity-40" />
        <p className="text-sm">Select a result to see its explanation</p>
      </div>
    );
  }

  // Flatten terms from all fields for the table
  const termRows: TermScore[] = explanation
    ? (explanation.fields ?? []).flatMap((f) =>
        f.terms.map((t) => ({
          term: t.term,
          field: f.field,
          tf: t.tf,
          idf: t.idf,
          score: t.score,
        }))
      ).sort((a, b) => b.score - a.score)
    : [];

  const modeLabel = MODES.find((m) => m.value === mode)?.label ?? mode;
  const showKeywordComponentNote = NON_KEYWORD_MODES.has(mode);

  return (
    <div className="flex-1 overflow-y-auto space-y-5 pr-1">
      {/* Doc header */}
      <div>
        <p className="text-xs text-gray-500 dark:text-gray-500 uppercase tracking-wide font-semibold mb-1">
          Selected Document
        </p>
        <h3 className="font-semibold text-gray-900 dark:text-gray-100 leading-snug">
          {hit.title || "(no title)"}
        </h3>
        {hit.url && (
          <a
            href={hit.url}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-blue-500 hover:underline break-all"
          >
            {hit.url}
          </a>
        )}
        <p className="text-xs text-gray-500 dark:text-gray-500 mt-0.5">{hit.domain}</p>
      </div>

      {/* Why did this rank */}
      <div className="bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded-lg px-4 py-3">
        <p className="text-sm font-semibold text-violet-800 dark:text-violet-300 flex items-center gap-2">
          <Info className="w-4 h-4" />
          Why did this rank #{rank}?
        </p>
        <p className="text-xs text-violet-700 dark:text-violet-400 mt-1">
          {explanation
            ? `Total BM25 score: ${(explanation.totalScore ?? 0).toFixed(4)} — computed across ${(explanation.fields ?? []).length} field(s)`
            : loading
            ? "Loading explanation…"
            : "No explanation available"}
        </p>
      </div>

      {/* Keyword component note badge for non-keyword modes */}
      {showKeywordComponentNote && (
        <div className="flex items-start gap-2 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-700 rounded-lg px-4 py-3">
          <Info className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
          <p className="text-xs text-blue-800 dark:text-blue-300">
            Showing BM25 keyword component of{" "}
            <span className="font-semibold">{modeLabel}</span> score. The /explain
            API uses multi_match BM25 internally; semantic and fusion components are
            not decomposable at the document level.
          </p>
        </div>
      )}

      {/* Rerank badge */}
      {mode === "reranked" && hit.rerankScore !== undefined && (
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700 rounded-lg px-4 py-3">
          <Zap className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              Rerank Score:{" "}
              <span className="font-mono">{(hit.rerankScore ?? 0).toFixed(4)}</span>
            </p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
              Cross-encoder score — higher means more relevant to the query in full context.
            </p>
          </div>
        </div>
      )}

      {/* Score breakdown */}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 animate-pulse">
          <BarChart2 className="w-4 h-4" />
          Fetching explanation…
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-500 dark:text-red-400">
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {explanation && !loading && (
        <>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
              Score Breakdown by Field
            </p>
            <StackedFieldBar fields={explanation.fields ?? []} />
          </div>

          {/* Field score list */}
          <div className="space-y-2">
            {(explanation.fields ?? [])
              .filter((f) => f.score > 0)
              .sort((a, b) => b.score - a.score)
              .map((f) => (
                <div
                  key={f.field}
                  className="flex items-center justify-between text-xs border border-gray-200 dark:border-gray-700 rounded-md px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm"
                      style={{ backgroundColor: FIELD_COLORS[f.field] ?? "#9ca3af" }}
                    />
                    <span className="font-medium text-gray-700 dark:text-gray-300">
                      {FIELD_LABELS[f.field] ?? f.field}
                    </span>
                  </div>
                  <span className="font-mono text-gray-600 dark:text-gray-400">
                    {f.score.toFixed(4)}
                  </span>
                </div>
              ))}
          </div>

          {/* Term detail table */}
          {termRows.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
                Term Detail
              </p>
              <div className="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-700">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold">Term</th>
                      <th className="text-left px-3 py-2 font-semibold">Field</th>
                      <th className="text-right px-3 py-2 font-semibold">TF</th>
                      <th className="text-right px-3 py-2 font-semibold">IDF</th>
                      <th className="text-right px-3 py-2 font-semibold">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {termRows.map((row, i) => (
                      <tr
                        key={i}
                        className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
                      >
                        <td className="px-3 py-2 font-mono text-violet-600 dark:text-violet-400">
                          {row.term}
                        </td>
                        <td className="px-3 py-2 text-gray-600 dark:text-gray-400">
                          {FIELD_LABELS[row.field] ?? row.field}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-gray-700 dark:text-gray-300">
                          {row.tf.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-gray-700 dark:text-gray-300">
                          {row.idf.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-gray-800 dark:text-gray-200">
                          {row.score.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BM25 explainer */}
          <BM25Section />
        </>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ExplainPage() {
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [index, setIndex] = useState(DEFAULT_INDEX);
  const [mode, setMode] = useState(DEFAULT_MODE);

  const [results, setResults] = useState<SearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [maxScore, setMaxScore] = useState(1);

  const [selectedHit, setSelectedHit] = useState<SearchHit | null>(null);
  const [selectedRank, setSelectedRank] = useState(1);
  const [explanation, setExplanation] = useState<ExplanationData | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const runSearch = async (q: string, idx: string, m: string) => {
    if (!q.trim()) return;
    setSearchLoading(true);
    setSearchError(null);
    setResults([]);
    setSelectedHit(null);
    setExplanation(null);

    try {
      const res = await fetch("/api/search-compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, index: idx }),
      });

      if (!res.ok) throw new Error(`Search failed: ${res.status}`);

      const data = await res.json();

      // /api/search-compare returns { keyword, semantic, hybrid, reranked } each with { hits }
      // Use the mode key directly for all 4 modes.
      const hits: SearchHit[] = (data[m]?.hits ?? []).slice(0, 5).map(
        (h: SearchHit, i: number) => ({ ...h, rank: i + 1 })
      );

      const top = hits.reduce((mx, h) => Math.max(mx, h.score ?? 0), 0);
      setMaxScore(top || 1);
      setResults(hits);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearchLoading(false);
    }
  };

  const loadExplanation = async (hit: SearchHit, idx: string, q: string) => {
    setSelectedHit(hit);
    setSelectedRank(hit.rank);
    setExplanation(null);
    setExplainError(null);
    setExplainLoading(true);

    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docId: hit._id, index: idx, query: q }),
      });

      if (!res.ok) throw new Error(`Explain failed: ${res.status}`);

      const data = await res.json();
      setExplanation(data);
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : "Failed to load explanation");
    } finally {
      setExplainLoading(false);
    }
  };

  // Auto-load on mount
  useEffect(() => {
    runSearch(DEFAULT_QUERY, DEFAULT_INDEX, DEFAULT_MODE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Search Explainability"
        description="Understand why each result ranked where it did — BM25 term scores, field weights, and reranker scores"
      />

      <div className="flex flex-1 overflow-hidden gap-0 divide-x divide-gray-200 dark:divide-gray-800">
        {/* ── Left Panel ── */}
        <div className="w-[420px] shrink-0 flex flex-col overflow-hidden">
          {/* Controls */}
          <div className="p-4 border-b border-gray-200 dark:border-gray-800 space-y-3">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") runSearch(query, index, mode);
              }}
              placeholder="Enter search query…"
              className="text-sm"
            />

            <div className="flex gap-2">
              <select
                value={index}
                onChange={(e) => setIndex(e.target.value)}
                className="flex-1 text-xs border border-gray-200 dark:border-gray-700 rounded-md px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
              >
                {INDICES.map((idx) => (
                  <option key={idx} value={idx}>
                    {idx}
                  </option>
                ))}
              </select>

              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="text-xs border border-gray-200 dark:border-gray-700 rounded-md px-2 py-1.5 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300"
              >
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              onClick={() => runSearch(query, index, mode)}
              disabled={searchLoading || !query.trim()}
              className="w-full gap-2"
              size="sm"
            >
              <Search className="w-4 h-4" />
              {searchLoading ? "Searching…" : "Run Search"}
            </Button>
          </div>

          {/* Results */}
          <div className="flex-1 overflow-y-auto p-4 space-y-2">
            {searchError && (
              <div className="flex items-center gap-2 text-sm text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {searchError}
              </div>
            )}

            {searchLoading && (
              <div className="space-y-2">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-16 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse"
                  />
                ))}
              </div>
            )}

            {!searchLoading &&
              results.map((hit) => {
                const isSelected = selectedHit?._id === hit._id;
                return (
                  <div
                    key={hit._id ?? hit.rank}
                    className={`rounded-lg border p-3 cursor-pointer transition-all ${
                      isSelected
                        ? "border-violet-400 dark:border-violet-600 bg-violet-50 dark:bg-violet-950/30"
                        : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 bg-white dark:bg-gray-900"
                    }`}
                    onClick={() => loadExplanation(hit, index, query)}
                  >
                    <div className="flex items-start gap-3">
                      {/* Rank badge */}
                      <div
                        className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                          isSelected
                            ? "bg-violet-500 text-white"
                            : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400"
                        }`}
                      >
                        {hit.rank}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {hit.title || "(no title)"}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-500 truncate">
                          {hit.domain}
                        </p>

                        <div className="flex items-center gap-2 mt-1.5">
                          <ScoreBar score={hit.score} maxScore={maxScore} />
                          <span className="font-mono text-xs text-gray-500 dark:text-gray-500">
                            {hit.score?.toFixed(3)}
                          </span>
                          {mode === "reranked" && hit.rerankScore !== undefined && (
                            <span className="flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400 font-mono">
                              <Zap className="w-3 h-3" />
                              {hit.rerankScore.toFixed(3)}
                            </span>
                          )}
                        </div>
                      </div>

                      <Button
                        size="sm"
                        variant={isSelected ? "default" : "outline"}
                        className="text-xs shrink-0 h-7 px-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          loadExplanation(hit, index, query);
                        }}
                      >
                        Explain
                      </Button>
                    </div>
                  </div>
                );
              })}

            {!searchLoading && !searchError && results.length === 0 && (
              <div className="flex flex-col items-center justify-center py-12 text-gray-400 dark:text-gray-600 gap-2">
                <Search className="w-8 h-8 opacity-40" />
                <p className="text-sm">Run a search to see results</p>
              </div>
            )}
          </div>
        </div>

        {/* ── Right Panel ── */}
        <div className="flex-1 flex flex-col overflow-hidden p-6">
          <div className="flex items-center gap-2 mb-5">
            <BarChart2 className="w-4 h-4 text-violet-500" />
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Score Explanation
            </h2>
            {selectedHit && (
              <span className="ml-auto text-xs text-gray-400 dark:text-gray-600 flex items-center gap-1">
                <Info className="w-3 h-3" />
                Click a result on the left to switch
              </span>
            )}
          </div>

          <RightPanel
            hit={selectedHit}
            rank={selectedRank}
            explanation={explanation}
            loading={explainLoading}
            error={explainError}
            mode={mode}
          />
        </div>
      </div>
    </div>
  );
}
