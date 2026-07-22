"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Navigation,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Minus,
  TrendingUp,
  Info,
  Search,
} from "lucide-react";

type FacetValue = {
  value: string;
  count: number;
  mlScore?: number;
  signalBoost?: number;
  finalRank?: number;
  baselineRank?: number;
};

// Simulate ML-ranked facet ordering using click signal weights
function simulateMLRanking(values: FacetValue[], query: string): FacetValue[] {
  // Simulate signal boosts based on query-facet affinity (deterministic for demo)
  const affinityMap: Record<string, Record<string, number>> = {
    medicaid: { "fideliscare.org": 0.95, "www.fideliscare.org": 0.9 },
    medicare: { "wellcare.com": 0.95, "www.wellcare.com": 0.9 },
    pharmacy: { "fideliscare.org": 0.7, "wellcare.com": 0.6 },
    child: { "fideliscare.org": 0.9 },
    enroll: { "fideliscare.org": 0.85, "wellcare.com": 0.6 },
    drug: { "wellcare.com": 0.8, "fideliscare.org": 0.5 },
    member: { "fideliscare.org": 0.75, "wellcare.com": 0.5 },
    provider: { "fideliscare.org": 0.8 },
  };

  const queryLower = query.toLowerCase();
  const affinity = Object.entries(affinityMap).find(([k]) => queryLower.includes(k))?.[1] ?? {};

  return values
    .map((v, i) => ({
      ...v,
      baselineRank: i + 1,
      signalBoost: affinity[v.value] ?? 0,
      mlScore: v.count / (values[0]?.count || 1) + (affinity[v.value] ?? 0) * 0.5,
    }))
    .sort((a, b) => (b.mlScore ?? 0) - (a.mlScore ?? 0))
    .map((v, i) => ({ ...v, finalRank: i + 1 }));
}

export default function DynamicNavPage() {
  const [index, setIndex] = useState("web-www-fideliscare-org");
  const [field, setField] = useState("domain");
  const [query, setQuery] = useState("medicaid");
  const [facetValues, setFacetValues] = useState<FacetValue[]>([]);
  const [mlRanked, setMlRanked] = useState<FacetValue[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mlEnabled, setMlEnabled] = useState(false);
  const [indices, setIndices] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/indices")
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data)
          ? data.map((d: string | { name: string }) => (typeof d === "string" ? d : d.name))
          : [];
        setIndices(list);
        // auto-load example facets on mount
        const params = new URLSearchParams({ index: "web-www-fideliscare-org", field: "domain", q: "medicaid" });
        fetch(`/api/dynamic-nav?${params}`).then(r => r.json()).then(facetData => {
          if (Array.isArray(facetData)) {
            setFacetValues(facetData);
            setQuery("medicaid");
            setMlRanked(simulateMLRanking(facetData, "medicaid"));
            setMlEnabled(true);
          }
        });
      });
  }, []);

  async function loadFacets() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ index, field, q: query });
      const res = await fetch(`/api/dynamic-nav?${params}`);
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        setFacetValues([]);
      } else {
        setFacetValues(data);
        if (mlEnabled && query) {
          setMlRanked(simulateMLRanking(data, query));
        } else {
          setMlRanked([]);
        }
      }
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }

  function applyML() {
    if (!facetValues.length) return;
    setMlRanked(simulateMLRanking(facetValues, query));
    setMlEnabled(true);
  }

  const displayValues = mlEnabled && mlRanked.length ? mlRanked : facetValues.map((v, i) => ({ ...v, baselineRank: i + 1, finalRank: i + 1 }));

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Dynamic Navigation Experience"
        description="ML-ranked facet ordering based on query-facet signal affinity — equivalent to Coveo DNE"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "Dynamic Navigation" }]}
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Info banner */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex gap-3">
          <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-sm text-blue-800">
            <strong>How DNE works:</strong> Capture query+facet+click triples as signals. Train a
            model on affinity between query terms and facet values. At query time, re-rank facet
            buckets by predicted click probability instead of document count. Coveo uses collaborative
            filtering; here we simulate with a query-affinity heuristic you can replace with real
            signal data.
          </div>
        </div>

        {/* Controls */}
        <div className="grid grid-cols-4 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Index</label>
            <select
              className="w-full h-9 text-sm border rounded px-2 bg-background"
              value={index}
              onChange={(e) => setIndex(e.target.value)}
            >
              {indices.map((i) => <option key={i} value={i}>{i}</option>)}
              {!indices.includes("providers") && <option value="providers">providers</option>}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Facet Field</label>
            <Input
              className="h-9 text-sm font-mono"
              value={field}
              onChange={(e) => setField(e.target.value)}
              placeholder="specialty.keyword"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Search Query (for ML ranking)</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-9 text-sm pl-8"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="cardiac specialist..."
              />
            </div>
          </div>
          <div className="flex items-end gap-2">
            <Button onClick={loadFacets} disabled={loading} size="sm">
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              Load Facets
            </Button>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {facetValues.length > 0 && (
          <div className="grid grid-cols-2 gap-6">
            {/* Baseline (count-ordered) */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">Baseline (by count)</span>
                <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">
                  Standard Aggregation
                </span>
              </div>
              <div className="border rounded-lg overflow-hidden">
                {facetValues.map((v, i) => (
                  <div
                    key={v.value}
                    className={`flex items-center gap-3 px-4 py-2.5 ${i % 2 === 0 ? "bg-background" : "bg-muted/20"}`}
                  >
                    <span className="text-xs text-muted-foreground w-5 text-right">{i + 1}</span>
                    <div className="flex-1">
                      <div className="text-sm">{v.value}</div>
                      <div className="h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                        <div
                          className="h-full bg-muted-foreground/30 rounded-full"
                          style={{ width: `${(v.count / (facetValues[0]?.count || 1)) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">{v.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* ML Ranked */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">ML-Ranked (query affinity)</span>
                <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded">
                  Signal-Boosted
                </span>
                {!mlEnabled && (
                  <Button size="sm" variant="outline" className="ml-auto h-7 text-xs" onClick={applyML}>
                    <TrendingUp className="w-3 h-3 mr-1" />
                    Apply ML Ranking
                  </Button>
                )}
              </div>
              {mlEnabled && mlRanked.length > 0 ? (
                <div className="border rounded-lg overflow-hidden">
                  {mlRanked.map((v, i) => {
                    const rankChange = (v.baselineRank ?? i + 1) - (v.finalRank ?? i + 1);
                    return (
                      <div
                        key={v.value}
                        className={`flex items-center gap-3 px-4 py-2.5 ${
                          i % 2 === 0 ? "bg-background" : "bg-muted/20"
                        } ${v.signalBoost && v.signalBoost > 0.5 ? "border-l-2 border-l-green-400" : ""}`}
                      >
                        <span className="text-xs text-muted-foreground w-5 text-right">{i + 1}</span>
                        <div className="flex-1">
                          <div className="text-sm flex items-center gap-1.5">
                            {v.value}
                            {v.signalBoost && v.signalBoost > 0.5 && (
                              <span className="text-xs bg-green-100 text-green-700 px-1 rounded">
                                boosted
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 bg-muted rounded-full mt-1 overflow-hidden">
                            <div
                              className="h-full bg-primary rounded-full"
                              style={{ width: `${(v.mlScore ?? 0) * 100}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1 text-xs">
                          {rankChange > 0 ? (
                            <span className="text-green-600 flex items-center">
                              <ArrowUp className="w-3 h-3" />+{rankChange}
                            </span>
                          ) : rankChange < 0 ? (
                            <span className="text-red-500 flex items-center">
                              <ArrowDown className="w-3 h-3" />{rankChange}
                            </span>
                          ) : (
                            <span className="text-muted-foreground flex items-center">
                              <Minus className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">{v.count}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="border-2 border-dashed rounded-lg p-8 text-center text-muted-foreground text-sm">
                  <Navigation className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>Enter a query and click "Apply ML Ranking" to see signal-reordered facets</p>
                </div>
              )}
            </div>
          </div>
        )}

        {!facetValues.length && !loading && (
          <div className="border-2 border-dashed rounded-lg p-12 text-center text-muted-foreground">
            <Navigation className="w-10 h-10 mx-auto mb-3 opacity-20" />
            <p className="text-sm">Load facets from an index to see baseline vs. ML-ranked ordering</p>
            <p className="text-xs mt-1">Try field: <code className="bg-muted px-1 rounded">domain</code> or <code className="bg-muted px-1 rounded">language</code> on <code className="bg-muted px-1 rounded">web-www-fideliscare-org</code></p>
          </div>
        )}

        {/* Signal capture info */}
        <div className="border rounded-lg p-4 space-y-2">
          <p className="text-sm font-medium">Signal Capture (Production)</p>
          <p className="text-xs text-muted-foreground">
            In production, capture facet click signals by calling{" "}
            <code className="bg-muted px-1 rounded">POST /api/dynamic-nav</code> with{" "}
            <code className="bg-muted px-1 rounded">
              {"{action: 'record_signal', sessionId, query, facetField, facetValue, signalType: 'click'}"}
            </code>
            . These signals accumulate in the <code className="bg-muted px-1 rounded">dynamic-nav-signals</code> index
            and can train a collaborative filtering model to replace the heuristic affinity above.
          </p>
        </div>
      </div>
    </div>
  );
}
