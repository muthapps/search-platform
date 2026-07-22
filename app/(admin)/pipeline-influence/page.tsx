"use client";

import { useState, useCallback, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Workflow,
  Tag,
  Lightbulb,
  GitBranch,
  Sparkles,
  BarChart3,
  ArrowRight,
  Play,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  TrendingUp,
  Search,
  Zap,
  Filter,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";

// ─── Types ──────────────────────────────────────────────────────────────────

type SearchMode = "keyword" | "semantic" | "hybrid" | "reranked";

interface Entity {
  text: string;
  label: string;
}

interface RewriteRule {
  label: string;
  before: string;
  after: string;
}

interface MatchedRule {
  id: string;
  name: string;
  action: "boost" | "filter" | "inject";
  detail: string;
}

interface SearchDoc {
  id: string;
  title: string;
  snippet: string;
  score: number;
}

interface PipelineStage {
  entities: Entity[];
  rewrites: RewriteRule[];
  intentLabel: string;
  intentScore: number;
  matchedRules: MatchedRule[];
  finalQuery: string;
}

interface RunResult {
  stage: PipelineStage;
  before: SearchDoc[];
  after: SearchDoc[];
  impactScore: number;
  rankChanges: number;
  newDocsSurfaced: number;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const EXAMPLE_QUERIES = [
  "medicaid renewal",
  "find doctor near me",
  "HARP behavioral health",
  "child health plus",
];

const NER_DICT: Record<string, Entity[]> = {
  "medicaid renewal": [
    { text: "medicaid", label: "PROGRAM" },
    { text: "renewal", label: "ACTION" },
  ],
  "find doctor near me": [
    { text: "doctor", label: "PROVIDER" },
    { text: "near me", label: "LOCATION" },
  ],
  "HARP behavioral health": [
    { text: "HARP", label: "PROGRAM" },
    { text: "behavioral health", label: "SERVICE" },
  ],
  "child health plus": [
    { text: "child health plus", label: "PROGRAM" },
  ],
};

const INTENT_DICT: Record<string, { label: string; score: number }> = {
  "medicaid renewal": { label: "Coverage Renewal", score: 0.94 },
  "find doctor near me": { label: "Provider Search", score: 0.91 },
  "HARP behavioral health": { label: "Program Inquiry", score: 0.88 },
  "child health plus": { label: "Plan Eligibility", score: 0.85 },
};

const REWRITE_RULES_FN = (q: string): RewriteRule[] => {
  const rules: RewriteRule[] = [];
  let cur = q;
  const checks: [RegExp, string, string][] = [
    [/\bHARP\b/g, "HealthierLife HARP behavioral health", "Acronym expand"],
    [/\bCHP\b/g, "Child Health Plus", "Acronym expand"],
    [/\bnear me\b/gi, "New York", "Location default (NY)"],
    [/\brenewal\b/gi, "renewal enrollment", "Intent expand"],
  ];
  for (const [re, replacement, label] of checks) {
    const next = cur.replace(re, replacement);
    if (next !== cur) {
      rules.push({ label, before: cur, after: next });
      cur = next;
    }
  }
  return rules;
};

const MATCHED_RULES_FN = (q: string): MatchedRule[] => {
  const rules: MatchedRule[] = [];
  if (/medicaid|essential plan/i.test(q))
    rules.push({ id: "r1", name: "Medicaid Program Boost", action: "boost", detail: "Boost Medicaid plan pages ×2.5" });
  if (/doctor|provider|network/i.test(q))
    rules.push({ id: "r2", name: "Provider Directory Inject", action: "inject", detail: "Inject provider search widget" });
  if (/HARP|behavioral|substance/i.test(q))
    rules.push({ id: "r3", name: "HARP Filter", action: "filter", detail: "Filter to HARP-eligible content" });
  if (/child|CHP|Child Health Plus/i.test(q))
    rules.push({ id: "r4", name: "CHP Eligibility Boost", action: "boost", detail: "Boost CHP eligibility pages ×2" });
  return rules;
};

const BEFORE_RESULTS: SearchDoc[] = [
  { id: "b1", title: "Medicaid Glossary", snippet: "Definition of Medicaid terms and acronyms.", score: 0.61 },
  { id: "b2", title: "General Coverage FAQ", snippet: "Frequently asked questions about coverage options.", score: 0.55 },
  { id: "b3", title: "Member Services Contact", snippet: "Call us for help with your plan.", score: 0.49 },
  { id: "b4", title: "Provider List PDF", snippet: "Download the full network provider list.", score: 0.43 },
];

const AFTER_RESULTS_FN = (q: string): SearchDoc[] => {
  const base: SearchDoc[] = [
    { id: "a1", title: "Annual Coverage Renewal Guide", snippet: "Step-by-step guide to complete your Medicaid renewal before expiration.", score: 0.96 },
    { id: "a2", title: "Essential Plan Member Benefits", snippet: "Comprehensive medical, prescription, and behavioral health coverage details.", score: 0.91 },
    { id: "a3", title: "Provider Access Online Portal", snippet: "Find in-network doctors and specialists using our online portal.", score: 0.87 },
    { id: "a4", title: "HARP HealthierLife Program", snippet: "Specialized behavioral health and substance use services for eligible members.", score: 0.83 },
  ];
  if (/HARP|behavioral/i.test(q)) return [base[3], base[1], base[0], base[2]];
  if (/doctor|provider/i.test(q)) return [base[2], base[0], base[1], base[3]];
  if (/child/i.test(q)) return [base[1], base[0], base[2], base[3]];
  return base;
};

const ACTION_COLORS: Record<string, string> = {
  boost: "bg-green-100 text-green-700 border-green-200",
  filter: "bg-orange-100 text-orange-700 border-orange-200",
  inject: "bg-blue-100 text-blue-700 border-blue-200",
};

const ENTITY_COLORS: Record<string, string> = {
  PROGRAM: "bg-purple-100 text-purple-700",
  ACTION: "bg-blue-100 text-blue-700",
  PROVIDER: "bg-teal-100 text-teal-700",
  LOCATION: "bg-green-100 text-green-700",
  SERVICE: "bg-orange-100 text-orange-700",
};

// ─── Stage Card ───────────────────────────────────────────────────────────────

function StageCard({
  icon,
  title,
  active,
  children,
  toggled,
  onToggle,
  toggleLabel,
}: {
  icon: React.ReactNode;
  title: string;
  active: boolean;
  children: React.ReactNode;
  toggled?: boolean;
  onToggle?: () => void;
  toggleLabel?: string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className={`border rounded-lg ${active ? "border-blue-300 bg-white shadow-sm" : "border-gray-200 bg-gray-50"}`}>
      <div className="flex items-center gap-2 px-4 py-3 cursor-pointer" onClick={() => setOpen((o) => !o)}>
        <div className={`p-1.5 rounded-md ${active ? "bg-blue-100 text-blue-600" : "bg-gray-200 text-gray-400"}`}>{icon}</div>
        <span className={`text-sm font-semibold ${active ? "text-gray-800" : "text-gray-400"}`}>{title}</span>
        {onToggle && active && (
          <button
            className="ml-auto flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800"
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
          >
            {toggled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
            {toggleLabel}
          </button>
        )}
        {!onToggle && <span className="ml-auto">{open ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}</span>}
      </div>
      {open && active && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function PipelineInfluencePage() {
  const [query, setQuery] = useState("medicaid renewal");
  const [searchMode, setSearchMode] = useState<SearchMode>("hybrid");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);

  // Toggle states
  const [applyEntitiesAsFilters, setApplyEntitiesAsFilters] = useState(true);
  const [useRewrittenQuery, setUseRewrittenQuery] = useState(true);
  const [applyRules, setApplyRules] = useState(true);

  const [expandedTrace, setExpandedTrace] = useState<string | null>(null);

  const runPipeline = useCallback(async () => {
    if (!query.trim()) return;
    setRunning(true);
    setResult(null);
    await new Promise((r) => setTimeout(r, 1200));

    const lq = query.toLowerCase().trim();
    const entities = NER_DICT[lq] ?? [{ text: query, label: "MISC" }];
    const intent = INTENT_DICT[lq] ?? { label: "General Inquiry", score: 0.7 };
    const rewrites = REWRITE_RULES_FN(query);
    const finalQuery = rewrites.length > 0 ? rewrites[rewrites.length - 1].after : query;
    const matchedRules = MATCHED_RULES_FN(finalQuery);
    const after = AFTER_RESULTS_FN(finalQuery);

    // Compute impact
    const beforeIds = BEFORE_RESULTS.map((d) => d.id);
    const afterIds = after.map((d) => d.id);
    const newDocs = afterIds.filter((id) => !beforeIds.includes(id)).length;
    const rankChanges = afterIds.reduce((acc, id, i) => {
      const bi = beforeIds.indexOf(id);
      return acc + (bi !== -1 && bi !== i ? 1 : 0);
    }, 0);
    const impactScore = Math.min(100, Math.round((newDocs * 25) + (rankChanges * 15) + (matchedRules.length * 10)));

    setResult({
      stage: { entities, rewrites, intentLabel: intent.label, intentScore: intent.score, matchedRules, finalQuery },
      before: BEFORE_RESULTS,
      after,
      impactScore,
      rankChanges,
      newDocsSurfaced: newDocs,
    });
    setRunning(false);
  }, [query]);

  // auto-trigger on mount with the default example query
  useEffect(() => {
    const timer = setTimeout(() => {
      runPipeline();
    }, 500);
    return () => clearTimeout(timer);
  }, [runPipeline]);

  const hasResult = result !== null;

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Search Pipeline Influence"
        description="Visualize how each ML Intelligence module modifies the search experience in real-time"
      />

      {/* Query Bar */}
      <div className="bg-white border border-gray-200 rounded-lg p-5 mb-6">
        <div className="flex gap-3 items-end flex-wrap">
          <div className="flex-1 min-w-48">
            <label className="block text-xs font-medium text-gray-600 mb-1">Query</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runPipeline()}
                placeholder="Enter a search query..."
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Search Mode</label>
            <select
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as SearchMode)}
              className="border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="keyword">Keyword</option>
              <option value="semantic">Semantic</option>
              <option value="hybrid">Hybrid</option>
              <option value="reranked">Reranked</option>
            </select>
          </div>
          <Button onClick={runPipeline} disabled={running || !query.trim()}>
            {running ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Play className="w-4 h-4 mr-1" />}
            Run Pipeline
          </Button>
        </div>

        {/* Example queries */}
        <div className="flex gap-2 mt-3 flex-wrap">
          <span className="text-xs text-gray-400 self-center">Examples:</span>
          {EXAMPLE_QUERIES.map((q) => (
            <button
              key={q}
              onClick={() => setQuery(q)}
              className="text-xs px-2 py-1 bg-gray-100 hover:bg-blue-50 hover:text-blue-700 rounded border border-gray-200 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {/* Pipeline Diagram */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2 mb-6 text-xs font-medium">
        {[
          { label: "Query Input", icon: <Search className="w-3 h-3" />, color: "bg-gray-100 text-gray-600" },
          null,
          { label: "NER", icon: <Tag className="w-3 h-3" />, color: "bg-purple-100 text-purple-700" },
          null,
          { label: "Query Intelligence", icon: <Lightbulb className="w-3 h-3" />, color: "bg-yellow-100 text-yellow-700" },
          null,
          { label: "Rules Engine", icon: <GitBranch className="w-3 h-3" />, color: "bg-orange-100 text-orange-700" },
          null,
          { label: "Embedding / Semantic", icon: <Sparkles className="w-3 h-3" />, color: "bg-blue-100 text-blue-700" },
          null,
          { label: "Reranker", icon: <BarChart3 className="w-3 h-3" />, color: "bg-green-100 text-green-700" },
          null,
          { label: "Results", icon: <Search className="w-3 h-3" />, color: "bg-gray-800 text-white" },
        ].map((node, i) =>
          node === null ? (
            <ArrowRight key={i} className="w-4 h-4 text-gray-300 shrink-0" />
          ) : (
            <span key={i} className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border border-transparent ${node.color} shrink-0`}>
              {node.icon}
              {node.label}
            </span>
          )
        )}
      </div>

      {hasResult && (
        <>
          {/* Impact Score Banner */}
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="bg-white border border-gray-200 rounded-lg p-4 text-center">
              <div className="text-3xl font-bold text-blue-600 mb-1">{result.impactScore}</div>
              <div className="text-xs text-gray-500">Pipeline Impact Score</div>
              <div className="text-xs text-gray-400 mt-1">vs raw keyword baseline</div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4 text-center">
              <div className="text-3xl font-bold text-green-600 mb-1">{result.newDocsSurfaced}</div>
              <div className="text-xs text-gray-500">New Docs Surfaced</div>
              <div className="text-xs text-gray-400 mt-1">not in raw results</div>
            </div>
            <div className="bg-white border border-gray-200 rounded-lg p-4 text-center">
              <div className="text-3xl font-bold text-orange-600 mb-1">{result.rankChanges}</div>
              <div className="text-xs text-gray-500">Rank Changes</div>
              <div className="text-xs text-gray-400 mt-1">positions shifted</div>
            </div>
          </div>

          {/* Pipeline Stages */}
          <div className="space-y-3 mb-6">
            {/* NER Stage */}
            <StageCard
              icon={<Tag className="w-4 h-4" />}
              title="1. Named Entity Recognition (NER)"
              active={true}
              toggled={applyEntitiesAsFilters}
              onToggle={() => setApplyEntitiesAsFilters((v) => !v)}
              toggleLabel={applyEntitiesAsFilters ? "Filters applied" : "Apply as filters"}
            >
              <div className="flex flex-wrap gap-2">
                {result.stage.entities.map((e, i) => (
                  <span key={i} className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full ${ENTITY_COLORS[e.label] ?? "bg-gray-100 text-gray-600"}`}>
                    <Tag className="w-3 h-3" />
                    <strong>{e.text}</strong>
                    <span className="opacity-60">· {e.label}</span>
                  </span>
                ))}
              </div>
            </StageCard>

            {/* Query Intelligence */}
            <StageCard
              icon={<Lightbulb className="w-4 h-4" />}
              title="2. Query Intelligence"
              active={true}
              toggled={useRewrittenQuery}
              onToggle={() => setUseRewrittenQuery((v) => !v)}
              toggleLabel={useRewrittenQuery ? "Using rewrite" : "Use rewritten query"}
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-gray-500">Intent:</span>
                  <span className="text-xs font-semibold bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded">
                    {result.stage.intentLabel}
                  </span>
                  <span className="text-xs text-gray-400">{(result.stage.intentScore * 100).toFixed(0)}% confidence</span>
                </div>
                {result.stage.rewrites.length > 0 ? (
                  <div className="space-y-1">
                    <p className="text-xs text-gray-500 mb-1">Rewrite rules applied:</p>
                    {result.stage.rewrites.map((r, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs">
                        <span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded shrink-0">{r.label}</span>
                        <span className="text-gray-400 line-through">{r.before}</span>
                        <ArrowRight className="w-3 h-3 text-gray-300 mt-0.5 shrink-0" />
                        <span className="text-green-700 font-medium">{r.after}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">No rewrite rules triggered for this query.</p>
                )}
                <div className="text-xs text-gray-500">
                  Final query: <code className="bg-gray-100 px-1.5 py-0.5 rounded text-gray-800">{result.stage.finalQuery}</code>
                </div>
              </div>
            </StageCard>

            {/* Rules Engine */}
            <StageCard
              icon={<GitBranch className="w-4 h-4" />}
              title="3. Rules Engine"
              active={true}
              toggled={applyRules}
              onToggle={() => setApplyRules((v) => !v)}
              toggleLabel={applyRules ? "Rules applied" : "Apply rules"}
            >
              {result.stage.matchedRules.length > 0 ? (
                <div className="space-y-2">
                  {result.stage.matchedRules.map((rule) => (
                    <div key={rule.id} className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded border font-medium ${ACTION_COLORS[rule.action]}`}>
                        {rule.action}
                      </span>
                      <span className="text-sm font-medium text-gray-700">{rule.name}</span>
                      <span className="text-xs text-gray-400 ml-auto">{rule.detail}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400">No rules matched for this query.</p>
              )}
            </StageCard>

            {/* Search Mode */}
            <StageCard icon={<Sparkles className="w-4 h-4" />} title="4. Search Mode" active={true}>
              <div className="flex gap-2">
                {(["keyword", "semantic", "hybrid", "reranked"] as SearchMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setSearchMode(m)}
                    className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${
                      searchMode === m
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-white text-gray-600 border-gray-200 hover:border-blue-300"
                    }`}
                  >
                    {m.charAt(0).toUpperCase() + m.slice(1)}
                  </button>
                ))}
              </div>
            </StageCard>
          </div>

          {/* Before / After */}
          <div className="grid grid-cols-2 gap-6">
            {/* Before */}
            <div>
              <h3 className="text-sm font-semibold text-gray-600 mb-3 flex items-center gap-2">
                <Filter className="w-4 h-4 text-gray-400" />
                Before Pipeline
                <span className="text-xs font-normal text-gray-400">(raw keyword)</span>
              </h3>
              <div className="space-y-2">
                {result.before.map((doc, i) => (
                  <div key={doc.id} className="border border-gray-200 rounded-lg p-3 bg-white">
                    <div className="flex items-start gap-2">
                      <span className="text-xs text-gray-400 w-4 shrink-0 mt-0.5">{i + 1}</span>
                      <div>
                        <div className="text-sm font-medium text-gray-700">{doc.title}</div>
                        <div className="text-xs text-gray-400 mt-0.5 leading-snug">{doc.snippet}</div>
                        <div className="text-xs text-gray-300 mt-1">Score: {doc.score.toFixed(2)}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* After */}
            <div>
              <h3 className="text-sm font-semibold text-blue-700 mb-3 flex items-center gap-2">
                <Zap className="w-4 h-4 text-blue-500" />
                After Pipeline
                <span className="text-xs font-normal text-blue-400">({searchMode})</span>
              </h3>
              <div className="space-y-2">
                {result.after.map((doc, i) => {
                  const beforeRank = result.before.findIndex((b) => b.id === doc.id);
                  const isNew = beforeRank === -1;
                  const rankDelta = !isNew ? beforeRank - i : null;
                  return (
                    <div
                      key={doc.id}
                      className={`border rounded-lg p-3 ${isNew ? "border-green-200 bg-green-50" : "border-blue-100 bg-white"}`}
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-xs text-gray-400 w-4 shrink-0 mt-0.5">{i + 1}</span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-sm font-medium text-gray-800">{doc.title}</span>
                            {isNew && (
                              <span className="text-xs bg-green-200 text-green-800 px-1.5 py-0.5 rounded-full font-medium">New</span>
                            )}
                            {rankDelta !== null && rankDelta > 0 && (
                              <span className="text-xs text-green-600 flex items-center gap-0.5">
                                <TrendingUp className="w-3 h-3" />+{rankDelta}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5 leading-snug">{doc.snippet}</div>
                          {/* Pipeline trace */}
                          <button
                            className="text-xs text-blue-500 hover:text-blue-700 mt-1 flex items-center gap-1"
                            onClick={() => setExpandedTrace(expandedTrace === doc.id ? null : doc.id)}
                          >
                            <Info className="w-3 h-3" />
                            Pipeline trace
                            {expandedTrace === doc.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                          {expandedTrace === doc.id && (
                            <div className="mt-2 space-y-1 text-xs text-gray-500 bg-white border border-blue-100 rounded p-2">
                              {result.stage.entities.length > 0 && (
                                <div>NER: matched entities {result.stage.entities.map((e) => e.text).join(", ")}</div>
                              )}
                              {result.stage.rewrites.length > 0 && (
                                <div>Query rewrite: &quot;{result.stage.rewrites[result.stage.rewrites.length - 1].after}&quot;</div>
                              )}
                              {result.stage.matchedRules.length > 0 && (
                                <div>Rules: {result.stage.matchedRules.map((r) => r.name).join("; ")}</div>
                              )}
                              <div>Search mode: {searchMode} · Score: {doc.score.toFixed(2)}</div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {!hasResult && !running && (
        <div className="text-center py-16 text-gray-400">
          <Workflow className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Select an example query or type your own, then click <strong>Run Pipeline</strong>.</p>
        </div>
      )}

      {running && (
        <div className="flex items-center justify-center gap-3 py-16 text-blue-600">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-sm">Running pipeline stages...</span>
        </div>
      )}
    </div>
  );
}
