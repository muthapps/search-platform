"use client";

import { useState, useEffect, useCallback } from "react";
import { Search, Zap, Layers, TrendingUp, Info, CheckCircle, XCircle, AlertCircle, RefreshCw, ChevronDown, ChevronUp, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/AppShell";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Hit {
  rank: number;
  title: string;
  domain: string;
  description: string;
  score: number;
  highlights?: string[];
  matchedTerms?: string[];
}

interface ColumnResult {
  hits: Hit[];
  took: number;
  total: number;
  error?: string;
}

interface SearchResults {
  keyword: ColumnResult;
  semantic: ColumnResult;
  hybrid: ColumnResult;
  reranked: ColumnResult;
}

interface NerEntity {
  text: string;
  label: string;
  applied: boolean;
}

interface RuleMatch {
  name: string;
  description: string;
  applied: boolean;
}

interface Intelligence {
  entities: NerEntity[];
  rules: RuleMatch[];
  rewrites: string[];
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const EXAMPLE_QUERIES = [
  "medicaid renewal new york",
  "find a doctor near me",
  "child health plus benefits",
  "how to appeal a claim",
  "prescription drug coverage",
  "behavioral health HARP program",
];

const INDEX_OPTIONS = [
  { value: "web-www-fideliscare-org", label: "Fidelis Care (web-www-fideliscare-org)" },
  { value: "web-www-wellcare-com", label: "WellCare (web-www-wellcare-com)" },
];

const COLUMNS = [
  {
    key: "keyword" as const,
    label: "Keyword",
    subtitle: "Standard BM25 matching",
    icon: Search,
    color: "gray",
    headerBg: "bg-gray-100 dark:bg-gray-800",
    headerText: "text-gray-700 dark:text-gray-200",
    pillBg: "bg-gray-200 dark:bg-gray-700",
    pillText: "text-gray-700 dark:text-gray-200",
    border: "border-gray-200 dark:border-gray-700",
    scoreBg: "bg-gray-400",
  },
  {
    key: "semantic" as const,
    label: "ELSER Semantic",
    subtitle: "Concept-level understanding",
    icon: Zap,
    color: "blue",
    headerBg: "bg-blue-50 dark:bg-blue-950",
    headerText: "text-blue-700 dark:text-blue-300",
    pillBg: "bg-blue-100 dark:bg-blue-900",
    pillText: "text-blue-700 dark:text-blue-300",
    border: "border-blue-200 dark:border-blue-800",
    scoreBg: "bg-blue-500",
  },
  {
    key: "hybrid" as const,
    label: "Hybrid RRF",
    subtitle: "Best of both",
    icon: Layers,
    color: "purple",
    headerBg: "bg-purple-50 dark:bg-purple-950",
    headerText: "text-purple-700 dark:text-purple-300",
    pillBg: "bg-purple-100 dark:bg-purple-900",
    pillText: "text-purple-700 dark:text-purple-300",
    border: "border-purple-200 dark:border-purple-800",
    scoreBg: "bg-purple-500",
  },
  {
    key: "reranked" as const,
    label: "Reranked",
    subtitle: "Cross-encoder precision",
    icon: TrendingUp,
    color: "green",
    headerBg: "bg-green-50 dark:bg-green-950",
    headerText: "text-green-700 dark:text-green-300",
    pillBg: "bg-green-100 dark:bg-green-900",
    pillText: "text-green-700 dark:text-green-300",
    border: "border-green-200 dark:border-green-800",
    scoreBg: "bg-green-500",
  },
];

// ─── Competitive comparison data ───────────────────────────────────────────────

const COMPARISON_CAPABILITIES = [
  "Semantic Search",
  "Reranking",
  "Zero-Shot Classification",
  "NER",
  "Business Rules",
  "A/B Testing",
  "Open Source",
  "Self-Hosted",
  "No Training Data Needed",
  "Real-time Index",
];

type SupportLevel = "yes" | "no" | "partial" | "limited" | "hybrid";

interface CompetitorData {
  name: string;
  badge?: string;
  values: Record<string, SupportLevel>;
}

const COMPETITORS: CompetitorData[] = [
  {
    name: "This Platform",
    badge: "Open Source Advantage",
    values: {
      "Semantic Search": "yes",
      "Reranking": "yes",
      "Zero-Shot Classification": "yes",
      "NER": "yes",
      "Business Rules": "yes",
      "A/B Testing": "yes",
      "Open Source": "yes",
      "Self-Hosted": "yes",
      "No Training Data Needed": "yes",
      "Real-time Index": "yes",
    },
  },
  {
    name: "Algolia NeuralSearch",
    values: {
      "Semantic Search": "yes",
      "Reranking": "yes",
      "Zero-Shot Classification": "no",
      "NER": "no",
      "Business Rules": "yes",
      "A/B Testing": "yes",
      "Open Source": "no",
      "Self-Hosted": "no",
      "No Training Data Needed": "yes",
      "Real-time Index": "yes",
    },
  },
  {
    name: "Coveo Relevance Cloud",
    values: {
      "Semantic Search": "yes",
      "Reranking": "yes",
      "Zero-Shot Classification": "limited",
      "NER": "limited",
      "Business Rules": "yes",
      "A/B Testing": "yes",
      "Open Source": "no",
      "Self-Hosted": "hybrid",
      "No Training Data Needed": "partial",
      "Real-time Index": "yes",
    },
  },
  {
    name: "IBM Watson Discovery",
    values: {
      "Semantic Search": "yes",
      "Reranking": "yes",
      "Zero-Shot Classification": "yes",
      "NER": "yes",
      "Business Rules": "yes",
      "A/B Testing": "no",
      "Open Source": "no",
      "Self-Hosted": "yes",
      "No Training Data Needed": "yes",
      "Real-time Index": "limited",
    },
  },
];

// ─── Sub-components ────────────────────────────────────────────────────────────

function SupportBadge({ level, note }: { level: SupportLevel; note?: string }) {
  if (level === "yes") {
    return (
      <span className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 font-semibold">
        <CheckCircle className="w-4 h-4" /> Yes
        {note && <span className="text-xs text-gray-400 font-normal">({note})</span>}
      </span>
    );
  }
  if (level === "no") {
    return (
      <span className="inline-flex items-center gap-1 text-red-500 dark:text-red-400 font-semibold">
        <XCircle className="w-4 h-4" /> No
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-amber-500 dark:text-amber-400 font-semibold capitalize">
      <AlertCircle className="w-4 h-4" /> {level}
    </span>
  );
}

function ScoreBar({ score, bgClass }: { score: number; bgClass: string }) {
  const pct = Math.min(100, Math.round(score * 100));
  return (
    <div className="mt-1 flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${bgClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-400 tabular-nums w-8 text-right">{(score ?? 0).toFixed(2)}</span>
    </div>
  );
}

function HitCard({
  hit,
  scoreBg,
  border,
}: {
  hit: Hit;
  scoreBg: string;
  border: string;
}) {
  const [showTooltip, setShowTooltip] = useState(false);
  return (
    <div className={`relative rounded-lg border ${border} bg-white dark:bg-gray-900 p-3 shadow-sm`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <span className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full bg-gray-100 dark:bg-gray-700 text-xs flex items-center justify-center font-bold text-gray-500">
            {hit.rank}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-sm text-gray-900 dark:text-gray-100 leading-tight truncate">{hit.title}</p>
            <p className="text-xs text-blue-500 truncate">{hit.domain}</p>
          </div>
        </div>
        {hit.matchedTerms && hit.matchedTerms.length > 0 && (
          <button
            className="flex-shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            onMouseEnter={() => setShowTooltip(true)}
            onMouseLeave={() => setShowTooltip(false)}
            aria-label="Why this result?"
          >
            <Info className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <p className="mt-1.5 text-xs text-gray-600 dark:text-gray-400 line-clamp-2 leading-snug">
        {hit.description}
      </p>

      {hit.highlights && hit.highlights.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {hit.highlights.map((h, i) => (
            <span key={i} className="px-1.5 py-0.5 rounded text-xs bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300">
              {h}
            </span>
          ))}
        </div>
      )}

      <ScoreBar score={hit.score} bgClass={scoreBg} />

      {showTooltip && hit.matchedTerms && (
        <div className="absolute right-2 top-8 z-20 w-48 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg p-2.5 text-xs">
          <p className="font-semibold text-gray-700 dark:text-gray-200 mb-1">Key matched terms</p>
          <div className="flex flex-wrap gap-1">
            {hit.matchedTerms.map((t, i) => (
              <span key={i} className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ResultColumn({
  col,
  result,
  loading,
}: {
  col: (typeof COLUMNS)[number];
  result: ColumnResult | null;
  loading: boolean;
}) {
  const Icon = col.icon;
  return (
    <div className={`flex flex-col rounded-xl border ${col.border} overflow-hidden shadow-sm`}>
      {/* Column header */}
      <div className={`${col.headerBg} px-3 py-2.5 flex items-center gap-2`}>
        <Icon className={`w-4 h-4 ${col.headerText}`} />
        <div>
          <p className={`text-sm font-bold ${col.headerText}`}>{col.label}</p>
          <p className={`text-xs ${col.headerText} opacity-70`}>{col.subtitle}</p>
        </div>
      </div>

      {/* Meta row */}
      {result && !loading && (
        <div className="px-3 py-1.5 flex items-center gap-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${col.pillBg} ${col.pillText}`}>
            {result.total} results
          </span>
          <span className="text-xs text-gray-400">{result.took}ms</span>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2 space-y-2 bg-gray-50 dark:bg-gray-950 min-h-[200px]">
        {loading && (
          <div className="flex flex-col items-center justify-center h-32 gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-gray-400" />
            <span className="text-xs text-gray-400">Searching…</span>
          </div>
        )}
        {!loading && result?.error && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800">
            <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
            <p className="text-xs text-red-600 dark:text-red-400">{result.error}</p>
          </div>
        )}
        {!loading && !result && (
          <div className="flex flex-col items-center justify-center h-32 text-center">
            <Icon className="w-8 h-8 text-gray-200 dark:text-gray-700 mb-2" />
            <p className="text-xs text-gray-400">Run a search to see results</p>
          </div>
        )}
        {!loading && result && !result.error && result.hits.map((hit) => (
          <HitCard key={hit.rank} hit={hit} scoreBg={col.scoreBg} border={col.border} />
        ))}
      </div>
    </div>
  );
}

function SetupModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 max-w-lg w-full mx-4 p-6">
        <div className="flex items-center gap-3 mb-4">
          <Zap className="w-6 h-6 text-blue-500" />
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Quick Semantic Setup</h2>
        </div>
        <div className="space-y-3 text-sm text-gray-600 dark:text-gray-400">
          <p>Setting up the ELSER semantic index involves three steps:</p>
          <ol className="list-decimal list-inside space-y-2 ml-2">
            <li><span className="font-medium text-gray-800 dark:text-gray-200">Deploy ELSER model</span> — Downloads Elastic&apos;s sparse encoder model (~250 MB) into your cluster.</li>
            <li><span className="font-medium text-gray-800 dark:text-gray-200">Create semantic pipeline</span> — Sets up an ingest pipeline that runs ELSER over the <code className="px-1 bg-gray-100 dark:bg-gray-800 rounded text-xs">body_content</code> field.</li>
            <li><span className="font-medium text-gray-800 dark:text-gray-200">Reindex with embeddings</span> — Reindexes your documents through the pipeline, populating the <code className="px-1 bg-gray-100 dark:bg-gray-800 rounded text-xs">semantic_text</code> field.</li>
          </ol>
          <p className="text-amber-600 dark:text-amber-400 flex items-start gap-1.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            This is a one-time operation and may take several minutes depending on index size. The cluster will continue serving keyword search during setup.
          </p>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={onClose} className="bg-blue-600 hover:bg-blue-700 text-white">
            <Zap className="w-4 h-4 mr-1.5" /> Start Setup
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────

export default function SearchLabPage() {
  const [query, setQuery] = useState("medicaid renewal new york");
  const [index, setIndex] = useState("web-www-fideliscare-org");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [semanticReady, setSemanticReady] = useState<boolean | null>(null);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [intelligenceOpen, setIntelligenceOpen] = useState(false);
  const [competitiveOpen, setCompetitiveOpen] = useState(true);
  const [intelligence, setIntelligence] = useState<Intelligence | null>(null);
  const [entities, setEntities] = useState<NerEntity[]>([]);
  const [rules, setRules] = useState<RuleMatch[]>([]);

  // Poll semantic readiness
  const checkSemantic = useCallback(async () => {
    try {
      const res = await fetch("/api/semantic-setup");
      if (res.ok) {
        const data = await res.json();
        setSemanticReady(data.ready === true);
      }
    } catch {
      setSemanticReady(false);
    }
  }, []);

  useEffect(() => {
    checkSemantic();
    const interval = setInterval(checkSemantic, 15000);
    return () => clearInterval(interval);
  }, [checkSemantic]);

  const handleSearch = useCallback(async (q: string = query) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setLoading(true);
    setResults(null);
    setIntelligence(null);
    try {
      const res = await fetch("/api/search-compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, index }),
      });
      if (res.ok) {
        const data = await res.json();
        setResults({
          keyword: data.keyword ?? null,
          semantic: data.semantic ?? null,
          hybrid: data.hybrid ?? null,
          reranked: data.reranked ?? null,
        });
        if (data.intelligence) {
          setIntelligence(data.intelligence);
          setEntities((data.intelligence.entities ?? []).map((e: NerEntity) => ({ ...e, applied: true })));
          setRules((data.intelligence.rules ?? []).map((r: RuleMatch) => ({ ...r, applied: true })));
        }
      }
    } catch {
      // Surface error per column
      const errCol: ColumnResult = { hits: [], took: 0, total: 0, error: "Request failed" };
      setResults({ keyword: errCol, semantic: errCol, hybrid: errCol, reranked: errCol });
    } finally {
      setLoading(false);
    }
  }, [query, index]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleSearch();
  };

  return (
    <div className="flex flex-col gap-6 pb-12">
      <PageHeader
        title="Search Experience Lab"
        description="Compare keyword, semantic, hybrid, and reranked search on your real data — see exactly what changes and why"
      />

      {/* ── Query bar ── */}
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder='Try: medicaid renewal new york, find a doctor, child health plus benefits'
              className="pl-10 h-12 text-base"
            />
          </div>

          {/* Index selector */}
          <select
            value={index}
            onChange={(e) => setIndex(e.target.value)}
            className="h-12 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm px-3 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {INDEX_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>

          {/* Semantic status */}
          <div className="flex items-center gap-2">
            {semanticReady === null && (
              <span className="flex items-center gap-1.5 text-xs text-gray-400 px-3 h-12 rounded-md border border-gray-200 dark:border-gray-700">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Checking…
              </span>
            )}
            {semanticReady === true && (
              <span className="flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400 font-medium px-3 h-12 rounded-md border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950">
                <CheckCircle className="w-4 h-4" /> Semantic Index Ready
              </span>
            )}
            {semanticReady === false && (
              <Button
                variant="outline"
                className="h-12 border-amber-300 text-amber-700 dark:text-amber-400 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950"
                onClick={() => setShowSetupModal(true)}
              >
                <AlertCircle className="w-4 h-4 mr-1.5" /> Setup Semantic Index
              </Button>
            )}
          </div>

          <Button
            onClick={() => handleSearch()}
            disabled={loading || !query.trim()}
            className="h-12 px-6 bg-blue-600 hover:bg-blue-700 text-white font-semibold"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : <Search className="w-4 h-4 mr-2" />}
            Run All
          </Button>
        </div>

        {/* Example queries */}
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-gray-400 self-center">Try:</span>
          {EXAMPLE_QUERIES.map((q) => (
            <button
              key={q}
              onClick={() => { setQuery(q); handleSearch(q); }}
              className="text-xs px-3 py-1 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* ── 4-column results ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        {COLUMNS.map((col) => (
          <ResultColumn
            key={col.key}
            col={col}
            result={results?.[col.key] ?? null}
            loading={loading}
          />
        ))}
      </div>

      {/* ── Intelligence Pipeline ── */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <button
          className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          onClick={() => setIntelligenceOpen((v) => !v)}
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-indigo-500" />
            <span className="font-semibold text-sm text-gray-800 dark:text-gray-200">Intelligence Pipeline</span>
            {intelligence && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300">
                {entities.length} entities · {rules.length} rules · {intelligence.rewrites.length} rewrites
              </span>
            )}
          </div>
          {intelligenceOpen ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </button>

        {intelligenceOpen && (
          <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 bg-white dark:bg-gray-950">
            {/* NER Entities */}
            <div>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">NER Entities</p>
              {entities.length === 0 && (
                <p className="text-xs text-gray-400 italic">Run a search to see extracted entities</p>
              )}
              <div className="space-y-1.5">
                {entities.map((e, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 font-mono">{e.label}</span>
                      <span className="text-sm text-gray-700 dark:text-gray-300">{e.text}</span>
                    </div>
                    <button
                      onClick={() => setEntities((prev) => prev.map((x, j) => j === i ? { ...x, applied: !x.applied } : x))}
                      className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${e.applied ? "border-indigo-400 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400" : "border-gray-300 dark:border-gray-600 text-gray-400"}`}
                    >
                      {e.applied ? "On" : "Off"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Rule Matches */}
            <div>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Rule Matches</p>
              {rules.length === 0 && (
                <p className="text-xs text-gray-400 italic">No rules matched for this query</p>
              )}
              <div className="space-y-1.5">
                {rules.map((r, i) => (
                  <div key={i} className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{r.name}</p>
                      <p className="text-xs text-gray-400">{r.description}</p>
                    </div>
                    <button
                      onClick={() => setRules((prev) => prev.map((x, j) => j === i ? { ...x, applied: !x.applied } : x))}
                      className={`flex-shrink-0 text-xs px-2 py-0.5 rounded-full border transition-colors ${r.applied ? "border-green-400 bg-green-50 dark:bg-green-950 text-green-600 dark:text-green-400" : "border-gray-300 dark:border-gray-600 text-gray-400"}`}
                    >
                      {r.applied ? "On" : "Off"}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Query Rewrites */}
            <div>
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Query Rewrites</p>
              {(!intelligence || intelligence.rewrites.length === 0) && (
                <p className="text-xs text-gray-400 italic">No rewrites applied</p>
              )}
              <div className="space-y-1">
                {intelligence?.rewrites.map((r, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 flex-shrink-0" />
                    <span className="text-sm text-gray-700 dark:text-gray-300">{r}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Competitive Comparison ── */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <button
          className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          onClick={() => setCompetitiveOpen((v) => !v)}
        >
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-green-500" />
            <span className="font-semibold text-sm text-gray-800 dark:text-gray-200">Competitive Comparison</span>
          </div>
          {competitiveOpen ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </button>

        {competitiveOpen && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm bg-white dark:bg-gray-950">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  <th className="text-left px-4 py-3 text-gray-500 dark:text-gray-400 font-medium w-52">Capability</th>
                  {COMPETITORS.map((c) => (
                    <th key={c.name} className={`px-4 py-3 text-center font-semibold ${c.badge ? "text-green-700 dark:text-green-400" : "text-gray-700 dark:text-gray-300"}`}>
                      <div className="flex flex-col items-center gap-1">
                        <span>{c.name}</span>
                        {c.badge && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-400 font-medium whitespace-nowrap">
                            {c.badge}
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {COMPARISON_CAPABILITIES.map((cap) => (
                  <tr key={cap} className="hover:bg-gray-50 dark:hover:bg-gray-900/50 transition-colors">
                    <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300 font-medium">{cap}</td>
                    {COMPETITORS.map((c) => {
                      const level = c.values[cap];
                      // Note annotations
                      let note: string | undefined;
                      if (c.name === "Algolia NeuralSearch") {
                        if (cap === "Semantic Search") note = "proprietary";
                        if (cap === "Reranking") note = "proprietary";
                        if (cap === "Self-Hosted") note = "cloud only";
                      }
                      if (c.name === "Coveo Relevance Cloud") {
                        if (cap === "Business Rules") note = "QRE";
                        if (cap === "A/B Testing") note = "Qubit";
                      }
                      if (c.name === "IBM Watson Discovery") {
                        if (cap === "Self-Hosted") note = "Cloud Pak";
                      }
                      return (
                        <td key={c.name} className={`px-4 py-2.5 text-center ${c.badge ? "bg-green-50/50 dark:bg-green-950/20" : ""}`}>
                          <SupportBadge level={level} note={note} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Setup Modal ── */}
      {showSetupModal && <SetupModal onClose={() => setShowSetupModal(false)} />}
    </div>
  );
}
