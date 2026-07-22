"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Lightbulb,
  Play,
  AlertTriangle,
  Search,
  Sparkles,
  ArrowRight,
  Tag,
  Database,
  Loader2,
} from "lucide-react";

type IntentResult = { label: string; score: number };
type QueryEntity = { text: string; label: string; start: number; end: number; score?: number };

const ENTITY_COLORS: Record<string, string> = {
  PER: "bg-blue-100 text-blue-800",
  LOC: "bg-green-100 text-green-800",
  ORG: "bg-purple-100 text-purple-800",
  MISC: "bg-orange-100 text-orange-800",
};

const EXAMPLE_QUERIES = [
  "how do I renew my medicaid coverage in new york",
  "compare essential plan vs child health plus benefits",
  "wellcare medicare prescription drug formulary",
  "find a doctor accepting fidelis care medicaid",
  "enroll in HARP behavioral health plan fidelis",
];

const DEFAULT_INDEX = "web-www-fideliscare-org";

const REWRITE_RULES = [
  { trigger: /\bCHP\b/g, replacement: "Child Health Plus", label: "Acronym expand" },
  { trigger: /\bHARP\b/g, replacement: "HealthierLife HARP behavioral health", label: "Program expand" },
  { trigger: /\bfidelis\b/gi, replacement: "Fidelis Care", label: "Brand normalize" },
  { trigger: /\bwellcare\b/gi, replacement: "Wellcare Medicare", label: "Brand normalize" },
  { trigger: /\brenew\b/gi, replacement: "renew coverage enrollment", label: "Intent expand" },
  { trigger: /\bnear me\b/gi, replacement: "New York", label: "Location default (NY)" },
];

function applyRewrites(query: string) {
  let result = query;
  const applied: { label: string; before: string; after: string }[] = [];
  for (const rule of REWRITE_RULES) {
    const before = result;
    result = result.replace(rule.trigger, rule.replacement).trim();
    if (result !== before) applied.push({ label: rule.label, before, after: result });
  }
  return { rewritten: result, steps: applied };
}

export default function QueryIntelligencePage() {
  const [query, setQuery] = useState("how do I renew my medicaid coverage in new york");
  const [intentResults, setIntentResults] = useState<IntentResult[]>([]);
  const [queryEntities, setQueryEntities] = useState<QueryEntity[]>([]);
  const [intentLoading, setIntentLoading] = useState(false);
  const [nerLoading, setNerLoading] = useState(false);
  const [intentError, setIntentError] = useState<string | null>(null);
  const [nerError, setNerError] = useState<string | null>(null);
  const [intentLabels, setIntentLabels] = useState(
    "medicaid-eligibility, medicare-enrollment, find-provider, pharmacy-coverage, plan-comparison, member-portal, behavioral-health, renewal, eligibility-check"
  );
  const [rewriteSteps, setRewriteSteps] = useState<{ label: string; before: string; after: string }[]>([]);
  const [rewrittenQuery, setRewrittenQuery] = useState("");

  // Index selector state
  const [indices, setIndices] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(DEFAULT_INDEX);
  const [loadingFromIndex, setLoadingFromIndex] = useState(false);

  // Fetch indices on mount
  useEffect(() => {
    fetch("/api/indices")
      .then((r) => r.json())
      .then((data) => {
        const raw = Array.isArray(data) ? data : (data?.indices ?? []);
        const list: string[] = raw.map((d: string | { name: string }) =>
          typeof d === "string" ? d : d.name
        );
        setIndices(list);
        if (!list.includes(DEFAULT_INDEX) && list.length > 0) {
          setSelectedIndex(list[0]);
        }
      })
      .catch(() => {});
  }, []);

  async function loadQueryFromIndex() {
    setLoadingFromIndex(true);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "*", indexName: selectedIndex, hitsPerPage: 1 }),
      });
      const data = await res.json();
      const hit = data?.hits?.[0] ?? data?.results?.[0];
      if (hit) {
        const src = hit._source ?? hit;
        const title = src.title ?? src.name ?? "";
        // Build a natural-language query from the title's key words
        if (title) {
          const words = title
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
            .filter((w: string) => w.length > 3)
            .slice(0, 6)
            .join(" ");
          setQuery(words || title.toLowerCase().slice(0, 80));
        }
      }
    } catch {}
    setLoadingFromIndex(false);
  }

  async function runIntent() {
    setIntentLoading(true);
    setIntentError(null);
    const labels = intentLabels.split(",").map((l) => l.trim()).filter(Boolean);
    try {
      const res = await fetch("/api/query-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "classify_intent", query, labels }),
      });
      const data = await res.json();
      if (data.error) {
        setIntentError(data.error);
      } else {
        const r = data.inference_results?.[0] ?? {};
        setIntentResults(
          (r.top_classes ?? []).map((c: Record<string, unknown>) => ({
            label: c.class_name as string,
            score: c.class_probability as number,
          }))
        );
      }
    } catch (e) {
      setIntentError(String(e));
    }
    setIntentLoading(false);
  }

  async function runQueryNER() {
    setNerLoading(true);
    setNerError(null);
    try {
      const res = await fetch("/api/query-intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ner_query", query }),
      });
      const data = await res.json();
      if (data.error) {
        setNerError(data.error);
      } else {
        const hits = data.inference_results?.[0]?.entities ?? [];
        setQueryEntities(
          hits.map((h: Record<string, unknown>) => ({
            text: h.entity as string,
            label: ((h.class_name as string) ?? "").toUpperCase(),
            start: (h.start_pos as number) ?? 0,
            end: (h.end_pos as number) ?? 0,
            score: h.class_probability as number,
          }))
        );
      }
    } catch (e) {
      setNerError(String(e));
    }
    setNerLoading(false);
  }

  function runRewrites() {
    const { rewritten, steps } = applyRewrites(query);
    setRewrittenQuery(rewritten);
    setRewriteSteps(steps);
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Query Intelligence"
        description="Zero-shot intent classification, query NER, and rewrite rules for smarter search"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "Query Intelligence" }]}
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Index selector + testing note */}
        <div className="flex items-center gap-3 p-3 bg-muted/40 border rounded-lg">
          <Database className="w-4 h-4 text-muted-foreground shrink-0" />
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Testing against:</span>
            <select
              className="text-xs border rounded px-2 py-1 bg-background flex-1 max-w-xs"
              value={selectedIndex}
              onChange={(e) => setSelectedIndex(e.target.value)}
            >
              {indices.length === 0 && (
                <option value={DEFAULT_INDEX}>{DEFAULT_INDEX}</option>
              )}
              {indices.map((idx) => (
                <option key={idx} value={idx}>{idx}</option>
              ))}
            </select>
            <span className="text-xs font-medium text-primary whitespace-nowrap">{selectedIndex}</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs shrink-0"
            disabled={loadingFromIndex}
            onClick={loadQueryFromIndex}
          >
            {loadingFromIndex ? (
              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
            ) : (
              <Database className="w-3 h-3 mr-1" />
            )}
            Load from Index
          </Button>
        </div>

        {/* Query input */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium">Test Query</label>
            <div className="flex gap-1 flex-wrap">
              {EXAMPLE_QUERIES.map((q, i) => (
                <button
                  key={i}
                  onClick={() => setQuery(q)}
                  className="text-xs px-2 py-0.5 rounded bg-muted hover:bg-accent"
                >
                  Ex {i + 1}
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-10 font-mono"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter a search query..."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Intent Classification */}
          <div className="border rounded-lg p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <span className="font-medium text-sm">Intent Classification</span>
            </div>
            <div className="space-y-2">
              <label className="text-xs text-muted-foreground">Candidate intent labels</label>
              <Input
                className="text-xs h-8"
                value={intentLabels}
                onChange={(e) => setIntentLabels(e.target.value)}
              />
            </div>
            <Button onClick={runIntent} disabled={intentLoading} size="sm" className="w-full">
              <Play className="w-3.5 h-3.5 mr-1.5" />
              {intentLoading ? "Classifying..." : "Classify Intent"}
            </Button>
            {intentError && (
              <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-700">
                <AlertTriangle className="w-3 h-3 inline mr-1" />
                {intentError.includes("license") ? "Requires Platinum + deployed zero-shot model." : intentError}
              </div>
            )}
            {intentResults.length > 0 && (
              <div className="space-y-2">
                {intentResults.slice(0, 5).map((r) => (
                  <div key={r.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium capitalize">{r.label}</span>
                      <span className="text-muted-foreground">{(r.score * 100).toFixed(0)}%</span>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${(r.score * 100).toFixed(0)}%` }}
                      />
                    </div>
                  </div>
                ))}
                <div className="text-xs text-muted-foreground pt-1 border-t">
                  Top intent: <strong>{intentResults[0]?.label}</strong> —{" "}
                  {intentResults[0]?.label === "local"
                    ? "inject geo filter automatically"
                    : intentResults[0]?.label === "navigational"
                    ? "boost exact name matches"
                    : intentResults[0]?.label === "transactional"
                    ? "surface booking/schedule CTAs"
                    : "standard ranked results"}
                </div>
              </div>
            )}
          </div>

          {/* Query NER */}
          <div className="border rounded-lg p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-primary" />
              <span className="font-medium text-sm">Query Entity Recognition</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Detect named entities in the query to extract structured filters (location → geo filter,
              person → provider boost, org → facility filter).
            </p>
            <Button onClick={runQueryNER} disabled={nerLoading} size="sm" className="w-full">
              <Play className="w-3.5 h-3.5 mr-1.5" />
              {nerLoading ? "Running NER..." : "Run Query NER"}
            </Button>
            {nerError && (
              <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-700">
                <AlertTriangle className="w-3 h-3 inline mr-1" />
                {nerError.includes("license") ? "Requires Platinum + deployed NER model." : nerError}
              </div>
            )}
            {queryEntities.length > 0 ? (
              <div className="space-y-2">
                {queryEntities.map((e, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span
                      className={`text-xs px-2 py-0.5 rounded font-medium ${
                        ENTITY_COLORS[e.label] ?? "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {e.label}
                    </span>
                    <span className="text-xs font-mono">{e.text}</span>
                    {e.score && (
                      <span className="text-xs text-muted-foreground ml-auto">
                        {(e.score * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                ))}
                <div className="text-xs text-muted-foreground pt-1 border-t">
                  Extracted filters:{" "}
                  {queryEntities
                    .map((e) =>
                      e.label === "LOC"
                        ? `location="${e.text}"`
                        : e.label === "ORG"
                        ? `facility="${e.text}"`
                        : e.label === "PER"
                        ? `provider="${e.text}"`
                        : null
                    )
                    .filter(Boolean)
                    .join(", ")}
                </div>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground text-center py-4">
                Run NER to extract query entities
              </div>
            )}
          </div>

          {/* Query Rewrite Rules */}
          <div className="border rounded-lg p-4 space-y-4">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-primary" />
              <span className="font-medium text-sm">Rewrite Rules</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Rule-based query normalization — abbreviations, acronyms, stop-term removal. Runs
              before ML inference.
            </p>
            <Button onClick={runRewrites} size="sm" variant="outline" className="w-full">
              <Play className="w-3.5 h-3.5 mr-1.5" />
              Apply Rewrite Rules
            </Button>

            {rewriteSteps.length > 0 && (
              <div className="space-y-2">
                {rewriteSteps.map((step, i) => (
                  <div key={i} className="text-xs space-y-0.5">
                    <div className="text-muted-foreground font-medium">{step.label}</div>
                    <div className="flex items-center gap-1 font-mono">
                      <span className="line-through text-red-600 truncate">{step.before}</span>
                      <ArrowRight className="w-3 h-3 shrink-0 text-muted-foreground" />
                      <span className="text-green-700 truncate">{step.after}</span>
                    </div>
                  </div>
                ))}
                <div className="border-t pt-2">
                  <div className="text-xs text-muted-foreground">Final query:</div>
                  <div className="text-xs font-mono font-medium bg-muted px-2 py-1 rounded mt-1">
                    {rewrittenQuery || query}
                  </div>
                </div>
              </div>
            )}

            {rewriteSteps.length === 0 && (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground font-medium">Active rules:</p>
                {REWRITE_RULES.map((r, i) => (
                  <div key={i} className="text-xs flex gap-2 items-center">
                    <span className="text-muted-foreground font-mono">{r.trigger.source}</span>
                    <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    <span className="font-mono">{r.replacement || "(remove)"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Pipeline flow */}
        <div className="border rounded-lg p-4 space-y-3">
          <p className="text-sm font-medium">Query Intelligence Pipeline</p>
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { label: "Raw Query", color: "bg-gray-100 text-gray-700" },
              { label: "Rewrite Rules", color: "bg-blue-100 text-blue-800" },
              { label: "Query NER → Filters", color: "bg-purple-100 text-purple-800" },
              { label: "Intent Classification", color: "bg-green-100 text-green-800" },
              { label: "ML Ranking / Boost", color: "bg-orange-100 text-orange-800" },
              { label: "Results", color: "bg-gray-100 text-gray-700" },
            ].map((step, i, arr) => (
              <div key={i} className="flex items-center gap-2">
                <span className={`text-xs px-3 py-1 rounded-full font-medium ${step.color}`}>
                  {step.label}
                </span>
                {i < arr.length - 1 && <ArrowRight className="w-4 h-4 text-muted-foreground shrink-0" />}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Rewrite rules normalize the query first (fast, no ML), then NER extracts structured
            filters, then zero-shot classifies intent to drive ranking strategy.
          </p>
        </div>
      </div>
    </div>
  );
}
