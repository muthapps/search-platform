"use client";

import { useState, useEffect, useCallback } from "react";
import {
  UserCircle, Plus, Trash2, CheckCircle, AlertCircle, ExternalLink,
  BookOpen, Sliders, FlaskConical, TrendingUp, ArrowUpDown, RefreshCw
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PersonalizationConfig, SignalConfig, LTRFeature, Experiment } from "@/types";

const SIGNAL_ICONS: Record<string, string> = {
  click: "👆", conversion: "✅", impression: "👁", bookmark: "🔖", skip: "⏭",
  clicked: "👆", converted: "✅", impressed: "👁",
};

const FEATURE_TEMPLATES: { label: string; what: string; feature: Omit<LTRFeature, "id"> }[] = [
  { label: "BM25 Score",      what: "Base relevance score from Elasticsearch full-text match",
    feature: { name: "bm25_score",      type: "query_score",  weight: 1.0, params: {} } },
  { label: "Click CTR",       what: "How often users clicked this result in the past 30 days",
    feature: { name: "click_ctr",       type: "signal_count", weight: 2.0, params: { signal: "click", days: 30 } } },
  { label: "Conversion Rate", what: "How often clicks on this result led to a conversion",
    feature: { name: "conversion_rate", type: "signal_count", weight: 3.0, params: { signal: "conversion", days: 60 } } },
  { label: "Recency Boost",   what: "Documents updated recently score higher",
    feature: { name: "recency",         type: "field_value",  weight: 0.5, params: { field: "updatedAt", scale: "7d" } } },
  { label: "Popularity",      what: "A numeric field (e.g. view count) that indicates popularity",
    feature: { name: "popularity",      type: "field_value",  weight: 1.5, params: { field: "popularityScore" } } },
];

// Simulate how features re-score a list of ES hits (client-side preview)
function applyLTRWeights(
  hits: { id: string; score: number; title: string }[],
  features: LTRFeature[],
): { id: string; score: number; title: string; delta: number }[] {
  return hits.map((h, idx) => {
    let boost = 0;
    for (const f of features) {
      // Simulate: click CTR boosts top results more, recency boosts middle, popularity is random-ish
      if (f.type === "signal_count") boost += (f.weight ?? 0) * (1 / (idx + 1)) * 0.5;
      if (f.type === "field_value") boost += (f.weight ?? 0) * Math.random() * 0.3;
    }
    const newScore = Math.max(0, h.score + boost);
    return { ...h, score: newScore, delta: newScore - h.score };
  }).sort((a, b) => b.score - a.score);
}

interface HitPreview { id: string; score: number; title: string }

export default function PersonalizationPage() {
  const [tab, setTab] = useState<"signals" | "ltr" | "experiments">("signals");
  const [indices, setIndices] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState("");
  const [config, setConfig] = useState<PersonalizationConfig | null>(null);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // Live preview state
  const [previewQuery, setPreviewQuery] = useState("insurance plan");
  const [baselineHits, setBaselineHits] = useState<HitPreview[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Experiment form
  const [newExpName, setNewExpName] = useState("");
  const [newExpDesc, setNewExpDesc] = useState("");

  const showStatus = (type: "success" | "error", msg: string) => {
    setStatus({ type, msg }); setTimeout(() => setStatus(null), 4000);
  };

  useEffect(() => {
    fetch("/api/indices").then(r => r.ok ? r.json() : [])
      .then((list: { name: string }[] | string[]) => {
        const names = list.map(i => typeof i === "string" ? i : i.name).filter(n => !n.startsWith("."));
        setIndices(names);
        if (names.length && !selectedIndex) setSelectedIndex(names[0]);
      }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!selectedIndex) return;
    setLoading(true);
    try {
      const [cfgRes, expRes] = await Promise.all([
        fetch(`/api/personalization?indexName=${encodeURIComponent(selectedIndex)}`),
        fetch(`/api/personalization?type=experiments&indexName=${encodeURIComponent(selectedIndex)}`),
      ]);
      if (cfgRes.ok) setConfig(await cfgRes.json());
      if (expRes.ok) setExperiments(await expRes.json());
    } finally { setLoading(false); }
  }, [selectedIndex]);

  useEffect(() => { load(); }, [load]);

  async function saveConfig() {
    if (!config) return;
    setSaving(true);
    try {
      const res = await fetch("/api/personalization", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config, indexName: selectedIndex }),
      });
      if (res.ok) showStatus("success", "Personalization config saved.");
      else showStatus("error", "Save failed.");
    } finally { setSaving(false); }
  }

  function updateSignal(idx: number, field: keyof SignalConfig, value: unknown) {
    if (!config) return;
    setConfig({ ...config, signals: (config.signals ?? []).map((s, i) => i === idx ? { ...s, [field]: value } : s) });
  }

  function addFeature(template: typeof FEATURE_TEMPLATES[number]) {
    if (!config) return;
    setConfig({ ...config, features: [...(config.features ?? []), { ...template.feature, id: crypto.randomUUID() }] });
  }

  function removeFeature(id: string) {
    if (!config) return;
    setConfig({ ...config, features: (config.features ?? []).filter(f => f.id !== id) });
  }

  function updateFeatureWeight(id: string, w: number) {
    if (!config) return;
    setConfig({ ...config, features: (config.features ?? []).map(f => f.id === id ? { ...f, weight: w } : f) });
  }

  async function createExperiment() {
    if (!newExpName) return;
    const exp: Experiment = {
      id: crypto.randomUUID(),
      name: newExpName,
      description: newExpDesc,
      indexName: selectedIndex,
      status: "draft",
      variants: [
        { id: crypto.randomUUID(), name: "Control", trafficPercent: 50, description: "Baseline — no personalization", config: {} },
        { id: crypto.randomUUID(), name: "Treatment", trafficPercent: 50, description: "With LTR features", config: { features: config?.features ?? [] } },
      ],
      createdAt: new Date().toISOString(),
    };
    const res = await fetch("/api/personalization", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "experiment", ...exp }),
    });
    if (res.ok) { showStatus("success", "Experiment created."); setNewExpName(""); setNewExpDesc(""); load(); }
    else showStatus("error", "Failed to create experiment.");
  }

  // Fetch baseline results to power the live preview
  async function runPreview() {
    if (!selectedIndex || !previewQuery) return;
    setPreviewLoading(true);
    setShowPreview(true);
    try {
      const res = await fetch("/api/query-templates/execute", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          indexName: selectedIndex,
          body: { query: { multi_match: { query: previewQuery, fields: ["*"], type: "best_fields" } }, size: 8 },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const hits: HitPreview[] = (data.hits ?? []).map((h: { id: string; score: number; source: Record<string, unknown> }) => ({
          id: h.id,
          score: h.score,
          title: String(h.source?.title ?? h.source?.name ?? h.source?.url ?? h.id).slice(0, 60),
        }));
        setBaselineHits(hits);
      }
    } finally { setPreviewLoading(false); }
  }

  // Compute personalized scores by applying LTR weights to baseline
  const personalizedHits = (config?.features ?? []).length
    ? applyLTRWeights([...baselineHits], config!.features ?? [])
    : baselineHits.map(h => ({ ...h, delta: 0 }));

  const ranksChanged = personalizedHits.some((h, i) => baselineHits.findIndex(b => b.id === h.id) !== i);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Personalization & LTR"
        description="Configure user signals, learning-to-rank features, and A/B experiments"
        breadcrumbs={[{ label: "Pipeline" }, { label: "Personalization & LTR" }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1",
                status.type === "success" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.type === "success" ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
            {selectedIndex && (
              <a href={`/providers?index=${encodeURIComponent(selectedIndex)}`} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="text-primary border-primary hover:bg-primary hover:text-white">
                  <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open Search
                </Button>
              </a>
            )}
            {config && (
              <Button size="sm" onClick={saveConfig} disabled={saving}>
                {saving ? "Saving…" : "Save Config"}
              </Button>
            )}
          </div>
        }
      />

      <div className="flex-1 flex min-h-0">
        {/* Config column */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 min-w-0">

          {/* Guideline */}
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex gap-3">
            <BookOpen className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
            <div className="text-xs space-y-1.5">
              <p className="font-semibold text-blue-800">How personalization affects search results</p>
              <div className="text-blue-700 space-y-1">
                <p><strong>Signals</strong> — events (clicks, conversions) logged from your search UI. Higher weight = more influence on ranking.</p>
                <p><strong>LTR Features</strong> — signals are combined into a learning-to-rank score added on top of BM25. Adjust weights with the slider, then click <strong>Preview Impact</strong> to see how rankings shift.</p>
                <p><strong>Experiments</strong> — A/B test your feature configs against a control (no personalization) with configurable traffic split.</p>
                <p>When happy with the result, click <strong>Open Search</strong> to test with real queries.</p>
              </div>
            </div>
          </div>

          {/* Index picker */}
          <div className="bg-white rounded-xl border p-4 shadow-sm">
            <div className="flex gap-3 items-end">
              <div className="space-y-1.5 w-64">
                <label className="text-xs font-medium text-muted-foreground">Index</label>
                <select value={selectedIndex} onChange={e => setSelectedIndex(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30">
                  <option value="">Choose an index…</option>
                  {indices.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>
              {loading && <RefreshCw className="w-4 h-4 animate-spin text-muted-foreground mb-2" />}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 bg-muted/30 p-1 rounded-lg w-fit">
            {([
              ["signals",     "Signals",     UserCircle],
              ["ltr",         "LTR Features", Sliders],
              ["experiments", "Experiments", FlaskConical],
            ] as const).map(([t, label, Icon]) => (
              <button key={t} onClick={() => setTab(t)}
                className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                  tab === t ? "bg-white shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="w-3.5 h-3.5" />{label}
              </button>
            ))}
          </div>

          {/* Signals tab */}
          {tab === "signals" && config && (
            <div className="bg-white rounded-xl border p-4 shadow-sm space-y-3">
              <div>
                <h3 className="text-sm font-semibold">User Signals</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Events logged from your search UI. Higher weight means this signal has more influence on ranking.</p>
              </div>
              <div className="space-y-3">
                {(config.signals ?? []).map((signal, i) => (
                  <div key={signal.signalType} className="flex items-center gap-3 p-3 bg-muted/20 rounded-lg">
                    <span className="text-lg shrink-0">{SIGNAL_ICONS[signal.signalType] ?? "📌"}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-sm font-medium capitalize">{signal.signalType}</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Weight</span>
                          <span className="text-sm font-bold text-primary w-8 text-right">{signal.weight.toFixed(1)}</span>
                        </div>
                      </div>
                      <input type="range" min={0} max={5} step={0.1} value={signal.weight}
                        onChange={e => updateSignal(i, "weight", parseFloat(e.target.value))}
                        className="w-full accent-primary" />
                      <div className="flex justify-between text-xs text-muted-foreground mt-0.5">
                        <span>No influence (0)</span>
                        <span>Strong influence (5)</span>
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs shrink-0">
                      <input type="checkbox" checked={signal.enabled}
                        onChange={e => updateSignal(i, "enabled", e.target.checked)} className="rounded" />
                      On
                    </label>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
                💡 Signal data is collected from real user interactions. Higher click weight favors popular results; higher conversion weight favors results that drive actions.
              </p>
            </div>
          )}

          {/* LTR Features tab */}
          {tab === "ltr" && config && (
            <div className="space-y-3">
              <div className="bg-white rounded-xl border p-4 shadow-sm space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Learning-to-Rank Features</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Features combine signals + field values into a re-ranking score. Adjust weights, then use <strong>Preview Impact</strong> on the right to see ranking changes.
                  </p>
                </div>
                {(config.features ?? []).length === 0
                  ? <p className="text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-4 text-center">No features added yet. Add from templates below.</p>
                  : (
                  <div className="space-y-2">
                    {(config.features ?? []).map(f => {
                      const tmpl = FEATURE_TEMPLATES.find(t => t.feature.name === f.name);
                      return (
                        <div key={f.id} className="p-3 bg-muted/20 rounded-lg space-y-2">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium">{f.name.replace(/_/g, " ")}</p>
                              {tmpl && <p className="text-xs text-muted-foreground">{tmpl.what}</p>}
                            </div>
                            <button onClick={() => removeFeature(f.id)}
                              className="p-1 hover:bg-destructive/10 rounded shrink-0">
                              <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                            </button>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground shrink-0">Weight</span>
                            <input type="range" min={0} max={5} step={0.1} value={f.weight}
                              onChange={e => updateFeatureWeight(f.id, parseFloat(e.target.value))}
                              className="flex-1 accent-primary" />
                            <span className="text-sm font-bold text-primary w-8 text-right shrink-0">{(f.weight ?? 0).toFixed(1)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={cn("text-xs px-2 py-0.5 rounded-full border",
                              f.type === "query_score" ? "bg-blue-50 text-blue-700 border-blue-200" :
                              f.type === "signal_count" ? "bg-green-50 text-green-700 border-green-200" :
                              "bg-purple-50 text-purple-700 border-purple-200")}>
                              {f.type.replace(/_/g, " ")}
                            </span>
                            {f.params && Object.keys(f.params).length > 0 && (
                              <span className="text-xs text-muted-foreground font-mono">
                                {Object.entries(f.params).slice(0, 2).map(([k, v]) => `${k}=${v}`).join(", ")}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Feature templates */}
              <div className="bg-white rounded-xl border p-4 shadow-sm">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Add Feature from Template</p>
                <div className="grid grid-cols-1 gap-2">
                  {FEATURE_TEMPLATES.map(t => {
                    const alreadyAdded = (config.features ?? []).some(f => f.name === t.feature.name);
                    return (
                      <div key={t.label} className={cn("flex items-center justify-between p-3 rounded-lg border", alreadyAdded ? "bg-muted/20 opacity-60" : "bg-white hover:bg-accent")}>
                        <div>
                          <p className="text-sm font-medium">{t.label}</p>
                          <p className="text-xs text-muted-foreground">{t.what}</p>
                        </div>
                        <Button size="sm" variant="outline" className="shrink-0 h-7 text-xs ml-3"
                          onClick={() => addFeature(t)} disabled={alreadyAdded}>
                          {alreadyAdded ? "Added" : <><Plus className="w-3 h-3 mr-1" />Add</>}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Experiments tab */}
          {tab === "experiments" && (
            <div className="space-y-3">
              <div className="bg-white rounded-xl border p-4 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold">Create A/B Experiment</h3>
                <p className="text-xs text-muted-foreground">
                  Test your current LTR feature config (treatment) against no personalization (control) with a traffic split.
                </p>
                <div className="space-y-2">
                  <Input placeholder="Experiment name (e.g. Click CTR boost v2)" value={newExpName} onChange={e => setNewExpName(e.target.value)} />
                  <Input placeholder="Description (optional)" value={newExpDesc} onChange={e => setNewExpDesc(e.target.value)} />
                  <Button size="sm" onClick={createExperiment} disabled={!newExpName} className="w-full">
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> Create Experiment
                  </Button>
                </div>
              </div>

              {experiments.length > 0 && (
                <div className="space-y-2">
                  {experiments.map(exp => (
                    <div key={exp.id} className="bg-white rounded-xl border p-4 shadow-sm">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-sm font-semibold">{exp.name}</p>
                          {exp.description && <p className="text-xs text-muted-foreground mt-0.5">{exp.description}</p>}
                        </div>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full border",
                          exp.status === "running" ? "bg-green-50 text-green-700 border-green-200" :
                          exp.status === "draft" ? "bg-gray-50 text-gray-600 border-gray-200" :
                          "bg-blue-50 text-blue-700 border-blue-200")}>
                          {exp.status}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        {exp.variants.map((v, vi) => (
                          <div key={v.id} className={cn("flex-1 text-center p-2 rounded-lg",
                            vi === 0 ? "bg-muted/30" : "bg-primary/5 border border-primary/20")}>
                            <p className="text-xs text-muted-foreground">{vi === 0 ? "Control" : "Treatment"}</p>
                            <p className="text-sm font-medium">{v.name}</p>
                            <p className="text-xs text-muted-foreground">{v.trafficPercent}% traffic</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Impact Preview panel */}
        <div className="w-80 border-l bg-muted/10 flex flex-col overflow-hidden shrink-0">
          <div className="p-4 border-b bg-white space-y-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Preview Impact</p>
            </div>
            <p className="text-xs text-muted-foreground">See how your LTR weights change result rankings vs. the baseline (pure BM25).</p>
            <div className="flex gap-2">
              <Input value={previewQuery} onChange={e => setPreviewQuery(e.target.value)}
                onKeyDown={e => e.key === "Enter" && runPreview()}
                placeholder="Test query…" className="flex-1 text-xs h-8" />
              <Button size="sm" className="h-8 shrink-0 px-3" onClick={runPreview} disabled={previewLoading || !selectedIndex}>
                {previewLoading ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Run"}
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {!showPreview ? (
              <div className="text-center pt-10 text-muted-foreground">
                <TrendingUp className="w-8 h-8 mx-auto mb-2 opacity-20" />
                <p className="text-xs">Enter a query and click Run to fetch baseline results, then adjust feature weights to see how rankings change.</p>
              </div>
            ) : previewLoading ? (
              <div className="text-center pt-10">
                <RefreshCw className="w-6 h-6 animate-spin text-primary mx-auto mb-2" />
                <p className="text-xs text-muted-foreground">Fetching results…</p>
              </div>
            ) : baselineHits.length === 0 ? (
              <div className="text-center pt-10 text-muted-foreground">
                <p className="text-xs">No results returned. Try a different query or index.</p>
              </div>
            ) : (
              <>
                {ranksChanged && config?.features?.length ? (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-700 flex items-center gap-2">
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    LTR weights changed the ranking order
                  </div>
                ) : config?.features?.length ? (
                  <div className="bg-muted/30 rounded-lg px-3 py-2 text-xs text-muted-foreground">
                    Same ranking order — try adjusting feature weights (tab: LTR Features)
                  </div>
                ) : (
                  <div className="bg-muted/30 rounded-lg px-3 py-2 text-xs text-muted-foreground">
                    No LTR features configured — add features to see ranking impact
                  </div>
                )}

                {/* Side-by-side comparison */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5">Baseline (BM25)</p>
                    <div className="space-y-1.5">
                      {baselineHits.map((h, i) => (
                        <div key={h.id} className="bg-white rounded-lg border px-2 py-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs text-muted-foreground w-4 text-right shrink-0">{i + 1}</span>
                            <p className="text-xs truncate flex-1">{h.title}</p>
                          </div>
                          <div className="ml-5 flex items-center gap-1 mt-0.5">
                            <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
                              <div className="h-full bg-blue-400 rounded-full" style={{ width: `${Math.min(100, (h.score / Math.max(...baselineHits.map(x => x.score))) * 100)}%` }} />
                            </div>
                            <span className="text-xs font-mono text-muted-foreground shrink-0">{h.score.toFixed(2)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-primary mb-1.5">Personalized</p>
                    <div className="space-y-1.5">
                      {personalizedHits.map((h, i) => {
                        const baseRank = baselineHits.findIndex(b => b.id === h.id);
                        const moved = baseRank - i;
                        return (
                          <div key={h.id} className={cn("rounded-lg border px-2 py-1.5",
                            moved > 0 ? "bg-green-50 border-green-200" : moved < 0 ? "bg-red-50 border-red-200" : "bg-white")}>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-muted-foreground w-4 text-right shrink-0">{i + 1}</span>
                              <p className="text-xs truncate flex-1">{h.title}</p>
                              {moved !== 0 && (
                                <span className={cn("text-xs font-bold shrink-0", moved > 0 ? "text-green-600" : "text-red-500")}>
                                  {moved > 0 ? `+${moved}` : moved}
                                </span>
                              )}
                            </div>
                            <div className="ml-5 flex items-center gap-1 mt-0.5">
                              <div className="flex-1 h-1 bg-muted rounded-full overflow-hidden">
                                <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, (h.score / Math.max(...personalizedHits.map(x => x.score))) * 100)}%` }} />
                              </div>
                              <span className="text-xs font-mono text-muted-foreground shrink-0">{h.score.toFixed(2)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground text-center">
                  <span className="text-green-600 font-medium">Green</span> = moved up · <span className="text-red-500 font-medium">Red</span> = moved down
                </p>
                <p className="text-xs text-muted-foreground italic text-center">
                  Note: score changes are simulated — actual impact depends on live signal data.
                </p>

                {selectedIndex && (
                  <a href={`/providers?index=${encodeURIComponent(selectedIndex)}`} target="_blank" rel="noopener noreferrer">
                    <Button size="sm" className="w-full">
                      <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open Search with Personalization
                    </Button>
                  </a>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
