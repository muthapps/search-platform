"use client";

import { useState, useEffect, useCallback } from "react";
import { BarChart3, TrendingUp, AlertCircle, Clock, Search, RefreshCw, Hash, Database } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IndexPicker } from "@/components/search/IndexPicker";
import { cn, formatNumber } from "@/lib/utils";

type Range = "1d" | "7d" | "30d";

interface AnalyticsData {
  totalQueries: number;
  zeroResultCount: number;
  zeroResultRate: number;
  avgLatency: number;
  avgResultCount: number;
  uniqueQueries: number;
  topQueries: { query: string; count: number; avgResults: number; avgTook: number }[];
  zeroResultQueries: { query: string; count: number }[];
  searchModes: { mode: string; count: number }[];
  queriesOverTime: { date: string; ts: number; count: number }[];
  percentiles: Record<string, number>;
  resultsDistribution: { label: string; count: number }[];
  latencyDistribution: { label: string; count: number }[];
  topIndices: { index: string; count: number; avgTook: number; zeroResultRate: number }[];
  hourlyPattern: { hour: number; count: number }[];
  range: string;
}

function StatCard({ label, value, sub, icon: Icon, color, alert }: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; alert?: boolean;
}) {
  return (
    <div className={cn("bg-white rounded-lg border p-4", alert && "border-orange-200")}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className={cn("text-2xl font-bold mt-1 tabular-nums", alert && "text-orange-600")}>{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center shrink-0", color)}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
}

// SVG bar chart — fixes the invisible-bars problem by using explicit pixel heights
function TimeBarChart({ data, isHourly }: {
  data: { date: string; count: number }[];
  isHourly: boolean;
}) {
  if (!data.length) return <div className="h-32 flex items-center justify-center text-xs text-muted-foreground">No data</div>;

  const W = 560, H = 110, PL = 28, PB = 22, PR = 8, PT = 8;
  const cW = W - PL - PR;
  const cH = H - PT - PB;
  const maxVal = Math.max(...data.map(d => d.count), 1);
  const barW = Math.max(2, (cW / data.length) - 1);

  const yTicks = maxVal <= 5
    ? Array.from({ length: maxVal + 1 }, (_, i) => i)
    : [0, Math.round(maxVal / 2), maxVal];

  const step = Math.max(1, Math.floor(data.length / 6));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 130 }}>
      {yTicks.map((v) => {
        const y = PT + cH - (v / maxVal) * cH;
        return (
          <g key={v}>
            <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="#f3f4f6" strokeWidth={1} />
            <text x={PL - 3} y={y + 3.5} textAnchor="end" fontSize={8} fill="#9ca3af">{v}</text>
          </g>
        );
      })}

      {data.map((d, i) => {
        const x = PL + (i / data.length) * cW + (cW / data.length - barW) / 2;
        const bH = Math.max(d.count > 0 ? 2 : 0, (d.count / maxVal) * cH);
        const y = PT + cH - bH;
        const label = isHourly
          ? `${new Date(d.date).getUTCHours()}:00`
          : d.date.slice(5, 10);
        return (
          <g key={i}>
            <rect x={x} y={y} width={barW} height={bH}
              fill={d.count > 0 ? "hsl(var(--primary))" : "#f3f4f6"} opacity={d.count > 0 ? 0.75 : 1} rx={1}>
              <title>{label}: {d.count} queries</title>
            </rect>
            {i % step === 0 && (
              <text x={x + barW / 2} y={H - 5} textAnchor="middle" fontSize={8} fill="#9ca3af">{label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function HBarChart({ data, colorFn }: {
  data: { label: string; count: number }[];
  colorFn?: (i: number) => string;
}) {
  const max = Math.max(...data.map(d => d.count), 1);
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <div className="space-y-2.5">
      {data.map((d, i) => {
        const pct = (d.count / max) * 100;
        const share = total > 0 ? Math.round((d.count / total) * 100) : 0;
        const color = colorFn ? colorFn(i) : "bg-primary/60";
        return (
          <div key={d.label}>
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-xs text-muted-foreground font-mono">{d.label}</span>
              <span className="text-xs font-medium tabular-nums">{d.count} <span className="text-muted-foreground font-normal">({share}%)</span></span>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function HourlyHeatmap({ data }: { data: { hour: number; count: number }[] }) {
  const max = Math.max(...data.map(d => d.count), 1);
  return (
    <div className="space-y-1">
      <div className="flex gap-0.5">
        {data.map((d) => {
          const intensity = d.count > 0 ? Math.max(d.count / max, 0.15) : 0;
          return (
            <div key={d.hour} className="flex-1 h-8 rounded-sm cursor-default"
              style={{ backgroundColor: intensity > 0 ? `hsl(var(--primary) / ${intensity * 0.85})` : "#f3f4f6" }}
              title={`${d.hour}:00 — ${d.count} queries`} />
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-muted-foreground px-0.5">
        <span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span>
      </div>
    </div>
  );
}

const MODE_COLORS: Record<string, string> = {
  keyword: "bg-blue-100 text-blue-700",
  semantic: "bg-purple-100 text-purple-700",
  hybrid: "bg-green-100 text-green-700",
};

const RESULT_COLORS = ["bg-red-400", "bg-orange-400", "bg-yellow-400", "bg-green-400", "bg-emerald-500"];
const LATENCY_COLORS = ["bg-emerald-500", "bg-green-400", "bg-yellow-400", "bg-orange-400", "bg-red-500"];

export default function AnalyticsPage() {
  const [range, setRange] = useState<Range>("7d");
  const [indexFilter, setIndexFilter] = useState<string>("");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (r: Range, idx: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range: r });
      if (idx) params.set("schemaId", idx);
      const res = await fetch(`/api/analytics?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(range, indexFilter); }, [range, indexFilter, load]);

  const totalModeCount = data?.searchModes.reduce((s, m) => s + m.count, 0) ?? 1;
  const rangeLabel = range === "1d" ? "24 hours" : range === "7d" ? "7 days" : "30 days";

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Search Analytics"
        description="Monitor search usage, performance, and quality signals"
        breadcrumbs={[{ label: "Analytics" }, { label: "Search Analytics" }]}
        actions={
          <div className="flex items-center gap-2">
            <IndexPicker value={indexFilter} onChange={setIndexFilter} placeholder="All indices" />
            <div className="flex rounded-lg border overflow-hidden text-xs">
              {(["1d", "7d", "30d"] as Range[]).map((r) => (
                <button key={r} onClick={() => setRange(r)}
                  className={cn("px-3 py-1.5 font-medium transition-colors",
                    range === r ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {r === "1d" ? "24h" : r === "7d" ? "7 days" : "30 days"}
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => load(range, indexFilter)} disabled={loading}>
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-5 max-w-6xl">

        {error && (
          <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 px-4 py-3 rounded-lg">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
            {error.includes("index_not_found") && (
              <span className="text-muted-foreground ml-1">— run some searches first to generate logs.</span>
            )}
          </div>
        )}

        {!data && !error && !loading && (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <BarChart3 className="w-10 h-10 mb-3 opacity-30" />
            <p>No analytics data yet.</p>
            <p className="text-sm mt-1">Perform some searches to generate logs.</p>
          </div>
        )}

        {data && (
          <>
            {/* Row 1 — 6 stat cards */}
            <div className="grid grid-cols-6 gap-3">
              <StatCard label="Total Queries" value={formatNumber(data.totalQueries)}
                sub={`Last ${rangeLabel}`} icon={Search} color="bg-blue-50 text-blue-600" />
              <StatCard label="Unique Queries" value={formatNumber(data.uniqueQueries)}
                sub={`${data.totalQueries > 0 ? Math.round((data.uniqueQueries / data.totalQueries) * 100) : 0}% distinct`}
                icon={Hash} color="bg-indigo-50 text-indigo-600" />
              <StatCard label="Avg Latency" value={`${data.avgLatency}ms`}
                sub={`p95: ${Math.round(data.percentiles["95.0"] ?? 0)}ms`}
                icon={Clock} color="bg-green-50 text-green-600" />
              <StatCard label="Avg Results" value={data.avgResultCount}
                sub="per query" icon={TrendingUp} color="bg-teal-50 text-teal-600" />
              <StatCard label="Zero-Result Rate" value={`${data.zeroResultRate.toFixed(1)}%`}
                sub={`${formatNumber(data.zeroResultCount)} queries`}
                icon={AlertCircle}
                color={data.zeroResultRate > 10 ? "bg-orange-50 text-orange-600" : "bg-gray-50 text-gray-500"}
                alert={data.zeroResultRate > 10} />
              <StatCard label="Queries / Day"
                value={(() => {
                  const activeDays = data.queriesOverTime.filter(d => d.count > 0).length;
                  return activeDays > 0 ? formatNumber(Math.round(data.totalQueries / activeDays)) : "—";
                })()}
                sub="on active days" icon={BarChart3} color="bg-purple-50 text-purple-600" />
            </div>

            {/* Row 2 — Queries over time (full width) */}
            <div className="bg-white rounded-lg border p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold">Queries Over Time</h3>
                <span className="text-xs text-muted-foreground">
                  {data.queriesOverTime.length} {range === "1d" ? "hour" : "day"} buckets · {data.totalQueries} total
                </span>
              </div>
              <TimeBarChart data={data.queriesOverTime} isHourly={range === "1d"} />
            </div>

            {/* Row 3 — 3 columns */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white rounded-lg border p-5">
                <h3 className="text-sm font-semibold mb-4">Search Mode</h3>
                {data.searchModes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No data</p>
                ) : (
                  <div className="space-y-3">
                    {data.searchModes.map((m) => {
                      const pct = (m.count / totalModeCount) * 100;
                      return (
                        <div key={m.mode}>
                          <div className="flex items-center justify-between mb-1">
                            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", MODE_COLORS[m.mode] ?? "bg-gray-100 text-gray-600")}>
                              {m.mode}
                            </span>
                            <span className="text-xs text-muted-foreground">{m.count} ({pct.toFixed(0)}%)</span>
                          </div>
                          <div className="h-1.5 bg-muted rounded-full">
                            <div className="h-full bg-primary/50 rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-lg border p-5">
                <h3 className="text-sm font-semibold mb-4">Results per Query</h3>
                {data.resultsDistribution.every(d => d.count === 0) ? (
                  <p className="text-xs text-muted-foreground">No data</p>
                ) : (
                  <HBarChart data={data.resultsDistribution} colorFn={(i) => RESULT_COLORS[i] ?? "bg-primary/50"} />
                )}
              </div>

              <div className="bg-white rounded-lg border p-5">
                <h3 className="text-sm font-semibold mb-4">Latency Distribution</h3>
                {data.latencyDistribution.every(d => d.count === 0) ? (
                  <p className="text-xs text-muted-foreground">No data</p>
                ) : (
                  <HBarChart data={data.latencyDistribution} colorFn={(i) => LATENCY_COLORS[i] ?? "bg-primary/50"} />
                )}
              </div>
            </div>

            {/* Row 4 — Latency percentiles + Peak hours */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white rounded-lg border p-5">
                <h3 className="text-sm font-semibold mb-4">Latency Percentiles</h3>
                <div className="space-y-3">
                  {[["p50", "50.0"], ["p75", "75.0"], ["p90", "90.0"], ["p95", "95.0"], ["p99", "99.0"]].map(([lbl, key]) => {
                    const val = Math.round(data.percentiles[key] ?? 0);
                    const p99 = Math.round(data.percentiles["99.0"] ?? 1);
                    const pct = Math.min((val / Math.max(p99, 1)) * 100, 100);
                    return (
                      <div key={lbl}>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs font-mono text-muted-foreground">{lbl}</span>
                          <span className="text-xs font-semibold tabular-nums">{val}ms</span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full">
                          <div className={cn("h-full rounded-full", val > 500 ? "bg-red-400" : val > 200 ? "bg-orange-400" : "bg-green-400")}
                            style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="col-span-2 bg-white rounded-lg border p-5">
                <h3 className="text-sm font-semibold mb-1">Peak Activity — Hour of Day</h3>
                <p className="text-xs text-muted-foreground mb-4">Aggregated across the selected time range. Hover any cell for count.</p>
                <HourlyHeatmap data={data.hourlyPattern} />
              </div>
            </div>

            {/* Row 5 — Index usage (only if multiple) */}
            {data.topIndices.length > 0 && (
              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="px-5 py-3 border-b bg-muted/20">
                  <h3 className="text-sm font-semibold">Index Usage</h3>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="text-left px-4 py-2 font-medium">Index</th>
                      <th className="text-right px-4 py-2 font-medium">Queries</th>
                      <th className="text-right px-4 py-2 font-medium">Avg latency</th>
                      <th className="text-right px-4 py-2 font-medium">Zero-result %</th>
                      <th className="px-4 py-2 w-32" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.topIndices.map((idx) => {
                      const maxCount = data.topIndices[0]?.count ?? 1;
                      return (
                        <tr key={idx.index} className="border-b last:border-0 hover:bg-muted/5">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <Database className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                              <span className="font-mono text-xs">{idx.index}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatNumber(idx.count)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{idx.avgTook}ms</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className={cn("text-xs font-medium", idx.zeroResultRate > 10 ? "text-orange-600" : "text-muted-foreground")}>
                              {idx.zeroResultRate}%
                            </span>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="h-1.5 bg-muted rounded-full">
                              <div className="h-full bg-primary/40 rounded-full" style={{ width: `${(idx.count / maxCount) * 100}%` }} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Row 6 — Top queries + Zero-result queries */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="px-5 py-3 border-b bg-muted/20">
                  <h3 className="text-sm font-semibold">Top Queries</h3>
                </div>
                {data.topQueries.length === 0 ? (
                  <p className="p-5 text-sm text-muted-foreground">No queries logged yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="text-left px-4 py-2 font-medium">Query</th>
                        <th className="text-right px-4 py-2 font-medium">Count</th>
                        <th className="text-right px-4 py-2 font-medium">Avg results</th>
                        <th className="text-right px-4 py-2 font-medium">Avg ms</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topQueries.slice(0, 10).map((q, i) => (
                        <tr key={i} className="border-b last:border-0 hover:bg-muted/5">
                          <td className="px-4 py-2 font-mono text-xs truncate max-w-[140px]">{q.query}</td>
                          <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{q.count}</td>
                          <td className="px-4 py-2 text-right">
                            <span className={cn("text-xs font-medium", q.avgResults === 0 && "text-orange-600")}>{q.avgResults}</span>
                          </td>
                          <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{q.avgTook}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="px-5 py-3 border-b bg-muted/20 flex items-center gap-2">
                  <h3 className="text-sm font-semibold">Zero-Result Queries</h3>
                  {data.zeroResultCount > 0 && (
                    <Badge variant="warning" className="text-xs">{data.zeroResultCount} total</Badge>
                  )}
                </div>
                {data.zeroResultQueries.length === 0 ? (
                  <div className="p-5 text-center">
                    <p className="text-sm font-medium text-green-600">No zero-result queries</p>
                    <p className="text-xs text-muted-foreground mt-1">All searches are returning results.</p>
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-xs text-muted-foreground">
                        <th className="text-left px-4 py-2 font-medium">Query</th>
                        <th className="text-right px-4 py-2 font-medium">Times searched</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.zeroResultQueries.map((q, i) => (
                        <tr key={i} className="border-b last:border-0 hover:bg-muted/5">
                          <td className="px-4 py-2 font-mono text-xs text-orange-700">{q.query}</td>
                          <td className="px-4 py-2 text-right text-muted-foreground tabular-nums">{q.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
