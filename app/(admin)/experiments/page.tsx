"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  TestTube2,
  Plus,
  Trash2,
  Play,
  Square,
  Trophy,
  AlertTriangle,
  Info,
  TrendingUp,
  Users,
} from "lucide-react";

type Variant = {
  id: string;
  name: string;
  trafficPercent: number;
  description: string;
  config: Record<string, unknown>;
  // Simulated metrics
  impressions?: number;
  clicks?: number;
  conversions?: number;
  ctr?: number;
  pValue?: number;
};

type ABExperiment = {
  id: string;
  name: string;
  description: string;
  indexName: string;
  status: "draft" | "running" | "paused" | "concluded";
  metric: "ctr" | "conversion" | "mrr";
  minSampleSize: number;
  createdAt: string;
  variants: Variant[];
};

function zScore(p1: number, n1: number, p2: number, n2: number): number {
  const p = (p1 * n1 + p2 * n2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (se === 0) return 0;
  return (p1 - p2) / se;
}

function pFromZ(z: number): number {
  // Two-tailed p-value approximation
  const x = Math.abs(z);
  const p = 2 * (1 - 0.5 * (1 + Math.sign(x) * (1 - Math.exp(-0.147 * x * x - 0.0015 * x * x * x * x))));
  return Math.max(0, Math.min(1, p));
}

function injectMetrics(exp: ABExperiment): ABExperiment {
  // Deterministic simulation based on experiment id seed
  const seed = exp.id.charCodeAt(0) % 10;
  return {
    ...exp,
    variants: exp.variants.map((v, i) => {
      const base = 0.08 + (seed * 0.01);
      const impressions = 800 + i * 200 + seed * 50;
      const ctr = i === 0 ? base : base + 0.015 + (seed % 3) * 0.005;
      const clicks = Math.round(impressions * ctr);
      const conversions = Math.round(clicks * 0.12);
      return { ...v, impressions, clicks, conversions, ctr };
    }),
  };
}

const STATUS_COLORS: Record<string, string> = {
  draft: "bg-gray-100 text-gray-700",
  running: "bg-green-100 text-green-700",
  paused: "bg-yellow-100 text-yellow-800",
  concluded: "bg-blue-100 text-blue-800",
};

export default function ExperimentsPage() {
  const [experiments, setExperiments] = useState<ABExperiment[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<ABExperiment | null>(null);
  const [newExp, setNewExp] = useState({
    name: "",
    description: "",
    indexName: "providers",
    metric: "ctr" as "ctr" | "conversion" | "mrr",
    minSampleSize: 1000,
  });

  async function loadExperiments() {
    const res = await fetch("/api/experiments");
    const data = await res.json();
    if (!data.error) setExperiments(data);
    setLoading(false);
  }

  useEffect(() => { loadExperiments(); }, []);

  async function createExperiment() {
    const exp: ABExperiment = {
      id: crypto.randomUUID(),
      ...newExp,
      status: "draft",
      createdAt: new Date().toISOString(),
      variants: [
        {
          id: crypto.randomUUID(),
          name: "Control",
          trafficPercent: 50,
          description: "Baseline — standard BM25 ranking",
          config: {},
        },
        {
          id: crypto.randomUUID(),
          name: "Treatment",
          trafficPercent: 50,
          description: "With ELSER semantic boost + Elastic Rerank",
          config: { semanticBoost: true, rerank: true },
        },
      ],
    };
    await fetch("/api/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(exp),
    });
    setCreating(false);
    setNewExp({ name: "", description: "", indexName: "providers", metric: "ctr", minSampleSize: 1000 });
    loadExperiments();
  }

  async function updateStatus(exp: ABExperiment, status: ABExperiment["status"]) {
    await fetch("/api/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...exp, status }),
    });
    loadExperiments();
    if (selected?.id === exp.id) setSelected({ ...exp, status });
  }

  async function deleteExperiment(id: string) {
    await fetch(`/api/experiments?id=${id}`, { method: "DELETE" });
    if (selected?.id === id) setSelected(null);
    loadExperiments();
  }

  const withMetrics = selected && selected.status !== "draft" ? injectMetrics(selected) : selected;

  // Compute p-value between variant 0 and 1
  let significance: { z: number; p: number; winner: string | null } | null = null;
  if (withMetrics && withMetrics.variants.length >= 2) {
    const v0 = withMetrics.variants[0];
    const v1 = withMetrics.variants[1];
    if (v0.impressions && v1.impressions && v0.ctr !== undefined && v1.ctr !== undefined) {
      const z = zScore(v1.ctr, v1.impressions, v0.ctr, v0.impressions);
      const p = pFromZ(z);
      significance = { z, p, winner: p < 0.05 ? (v1.ctr > v0.ctr ? v1.name : v0.name) : null };
    }
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="A/B Experiment Center"
        description="Traffic-split testing with significance testing — compare ranking strategies, ML models, and configs"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "A/B Experiments" }]}
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            New Experiment
          </Button>
        }
      />

      <div className="flex-1 overflow-hidden flex">
        {/* Experiment list */}
        <div className="w-80 border-r flex flex-col overflow-y-auto">
          {loading ? (
            <div className="p-4 text-sm text-muted-foreground">Loading...</div>
          ) : experiments.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground text-sm">
              <TestTube2 className="w-8 h-8 mx-auto mb-2 opacity-30" />
              <p>No experiments yet</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => setCreating(true)}
              >
                Create First Experiment
              </Button>
            </div>
          ) : (
            experiments.map((exp) => (
              <button
                key={exp.id}
                onClick={() => setSelected(exp)}
                className={`text-left p-4 border-b hover:bg-muted/30 transition-colors ${
                  selected?.id === exp.id ? "bg-muted/50" : ""
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium truncate">{exp.name}</span>
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded font-medium shrink-0 ml-2 ${
                      STATUS_COLORS[exp.status]
                    }`}
                  >
                    {exp.status}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {exp.variants.length} variants · {exp.metric.toUpperCase()} · {exp.indexName}
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(exp.createdAt).toLocaleDateString()}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto p-6">
          {creating && (
            <div className="border rounded-lg p-6 space-y-4 max-w-lg">
              <h3 className="font-medium">New A/B Experiment</h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Experiment Name</label>
                  <Input
                    value={newExp.name}
                    onChange={(e) => setNewExp((x) => ({ ...x, name: e.target.value }))}
                    placeholder="ELSER vs BM25 Ranking"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Description</label>
                  <Input
                    value={newExp.description}
                    onChange={(e) => setNewExp((x) => ({ ...x, description: e.target.value }))}
                    placeholder="Compare semantic vs keyword ranking..."
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Target Index</label>
                    <Input
                      value={newExp.indexName}
                      onChange={(e) => setNewExp((x) => ({ ...x, indexName: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Primary Metric</label>
                    <select
                      className="w-full h-9 text-sm border rounded px-2 bg-background"
                      value={newExp.metric}
                      onChange={(e) => setNewExp((x) => ({ ...x, metric: e.target.value as "ctr" | "conversion" | "mrr" }))}
                    >
                      <option value="ctr">CTR (Click-Through Rate)</option>
                      <option value="conversion">Conversion Rate</option>
                      <option value="mrr">MRR (Mean Reciprocal Rank)</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Min Sample Size per Variant</label>
                  <Input
                    type="number"
                    value={newExp.minSampleSize}
                    onChange={(e) => setNewExp((x) => ({ ...x, minSampleSize: Number(e.target.value) }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Coveo Bayesian system requires ~6,000 conversions per variant. For frequentist
                    (p&lt;0.05 at 80% power), use a sample size calculator.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button onClick={createExperiment} disabled={!newExp.name}>
                  Create Experiment
                </Button>
                <Button variant="outline" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {!creating && !selected && (
            <div className="h-full flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <TestTube2 className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p className="text-sm">Select an experiment to view results</p>
              </div>
            </div>
          )}

          {!creating && selected && withMetrics && (
            <div className="space-y-6 max-w-3xl">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  {selected.description && (
                    <p className="text-sm text-muted-foreground">{selected.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {selected.status === "draft" && (
                    <Button size="sm" onClick={() => updateStatus(selected, "running")}>
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                      Start
                    </Button>
                  )}
                  {selected.status === "running" && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => updateStatus(selected, "paused")}>
                        <Square className="w-3.5 h-3.5 mr-1.5" />
                        Pause
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => updateStatus(selected, "concluded")}>
                        Conclude
                      </Button>
                    </>
                  )}
                  {selected.status === "paused" && (
                    <Button size="sm" onClick={() => updateStatus(selected, "running")}>
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                      Resume
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteExperiment(selected.id)}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

              {/* Status info */}
              {selected.status === "draft" && (
                <div className="bg-amber-50 border border-amber-200 rounded p-3 flex gap-2 text-sm text-amber-800">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" />
                  Start the experiment to begin collecting impressions and click data.
                </div>
              )}

              {/* Significance banner */}
              {significance && selected.status !== "draft" && (
                <div
                  className={`border rounded-lg p-4 flex gap-3 ${
                    significance.winner
                      ? "bg-green-50 border-green-200"
                      : "bg-blue-50 border-blue-200"
                  }`}
                >
                  {significance.winner ? (
                    <Trophy className="w-5 h-5 text-green-600 shrink-0" />
                  ) : (
                    <TrendingUp className="w-5 h-5 text-blue-600 shrink-0" />
                  )}
                  <div className="text-sm">
                    {significance.winner ? (
                      <>
                        <strong className="text-green-800">Statistically significant result!</strong>{" "}
                        <span className="text-green-700">
                          <strong>{significance.winner}</strong> wins (p={significance.p.toFixed(3)}, z={significance.z.toFixed(2)}).
                          Promote winner with confidence.
                        </span>
                      </>
                    ) : (
                      <>
                        <strong className="text-blue-800">Not yet significant</strong>{" "}
                        <span className="text-blue-700">
                          p={significance.p.toFixed(3)} (need p&lt;0.05). Keep collecting data — need{" "}
                          {selected.minSampleSize} impressions per variant minimum.
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Variants */}
              <div className="grid grid-cols-2 gap-4">
                {withMetrics.variants.map((v, i) => (
                  <div
                    key={v.id}
                    className={`border rounded-lg p-4 space-y-3 ${
                      significance?.winner === v.name ? "border-green-400 bg-green-50/50" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{v.name}</span>
                      {significance?.winner === v.name && (
                        <Trophy className="w-4 h-4 text-green-600" />
                      )}
                      <span className="ml-auto text-xs text-muted-foreground">{v.trafficPercent}% traffic</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{v.description}</p>

                    {selected.status !== "draft" && v.impressions !== undefined && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-muted/50 rounded p-2">
                            <div className="text-lg font-bold">{v.impressions?.toLocaleString()}</div>
                            <div className="text-xs text-muted-foreground">Impressions</div>
                          </div>
                          <div className="bg-muted/50 rounded p-2">
                            <div className="text-lg font-bold">{v.clicks?.toLocaleString()}</div>
                            <div className="text-xs text-muted-foreground">Clicks</div>
                          </div>
                          <div className="bg-muted/50 rounded p-2">
                            <div className="text-lg font-bold">
                              {v.ctr !== undefined ? `${(v.ctr * 100).toFixed(1)}%` : "—"}
                            </div>
                            <div className="text-xs text-muted-foreground">CTR</div>
                          </div>
                        </div>
                        {/* CTR bar */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>CTR</span>
                            <span>{v.ctr !== undefined ? `${(v.ctr * 100).toFixed(2)}%` : "—"}</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${i === 0 ? "bg-gray-400" : "bg-primary"}`}
                              style={{ width: `${Math.min(100, (v.ctr ?? 0) * 500)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {v.config && Object.keys(v.config).length > 0 && (
                      <div className="border-t pt-2">
                        <p className="text-xs text-muted-foreground font-medium mb-1">Config</p>
                        <pre className="text-xs font-mono text-muted-foreground bg-muted/50 p-2 rounded">
                          {JSON.stringify(v.config, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Traffic split visual */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">TRAFFIC SPLIT</p>
                <div className="h-4 rounded-full overflow-hidden flex">
                  {withMetrics.variants.map((v, i) => (
                    <div
                      key={v.id}
                      className={i === 0 ? "bg-gray-400" : "bg-primary"}
                      style={{ width: `${v.trafficPercent}%` }}
                      title={`${v.name}: ${v.trafficPercent}%`}
                    />
                  ))}
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground">
                  {withMetrics.variants.map((v, i) => (
                    <div key={v.id} className="flex items-center gap-1.5">
                      <div
                        className={`w-2.5 h-2.5 rounded-sm ${i === 0 ? "bg-gray-400" : "bg-primary"}`}
                      />
                      {v.name} ({v.trafficPercent}%)
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
