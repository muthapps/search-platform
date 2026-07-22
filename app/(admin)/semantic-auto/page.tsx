"use client";

import { useState, useEffect, useRef } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Wand2, CheckCircle2, Clock, AlertCircle, ExternalLink, RefreshCw } from "lucide-react";

interface IndexOption {
  name: string;
  docCount: number;
}

interface AnalysisField {
  name: string;
  type: string;
  recommendation: "recommended" | "optional";
}

interface AnalysisResult {
  fields: AnalysisField[];
  inferenceEndpoint: string;
  docCount: number;
  estimatedMinutes: number;
}

interface SemanticIndex {
  name: string;
  status: "ready" | "indexing" | "error";
  docCount: number;
  semanticDocCount: number;
}

export default function SemanticAutoPage() {
  const [indices, setIndices] = useState<IndexOption[]>([]);
  const [selectedIndex, setSelectedIndex] = useState("");
  const [loadingIndices, setLoadingIndices] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState("");

  const [settingUp, setSettingUp] = useState(false);
  const [setupProgress, setSetupProgress] = useState(0);
  const [setupComplete, setSetupComplete] = useState(false);
  const [setupError, setSetupError] = useState("");

  const [semanticIndices, setSemanticIndices] = useState<SemanticIndex[]>([]);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    fetch("/api/indices")
      .then((r) => r.json())
      .then((data) => {
        const raw = Array.isArray(data) ? data : (data.indices ?? []);
        setIndices(raw.map((d: string | { name: string }) => typeof d === "string" ? d : d.name));
      })
      .catch(() => setIndices([]))
      .finally(() => setLoadingIndices(false));

    fetchSemanticStatus();
  }, []);

  function fetchSemanticStatus() {
    setLoadingStatus(true);
    fetch("/api/semantic-auto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "list" }),
    })
      .then((r) => r.json())
      .then((data) => setSemanticIndices(data.indices ?? []))
      .catch(() => setSemanticIndices([]))
      .finally(() => setLoadingStatus(false));
  }

  async function handleAnalyze() {
    if (!selectedIndex) return;
    setAnalyzing(true);
    setAnalysis(null);
    setAnalysisError("");
    setSetupComplete(false);
    setSetupProgress(0);
    try {
      const res = await fetch("/api/semantic-auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "analyze", index: selectedIndex }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analysis failed");
      setAnalysis(data);
    } catch (e: unknown) {
      setAnalysisError(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSetup() {
    if (!selectedIndex || !analysis) return;
    setSettingUp(true);
    setSetupError("");
    setSetupProgress(5);

    try {
      const res = await fetch("/api/semantic-auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setup", index: selectedIndex }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Setup failed");

      // Poll for status
      pollRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch("/api/semantic-auto", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "status", index: selectedIndex }),
          });
          const statusData = await statusRes.json();
          const progress = statusData.progress ?? 0;
          setSetupProgress(progress);
          if (progress >= 100 || statusData.status === "complete") {
            clearInterval(pollRef.current!);
            setSetupProgress(100);
            setSetupComplete(true);
            setSettingUp(false);
            fetchSemanticStatus();
          } else if (statusData.status === "error") {
            clearInterval(pollRef.current!);
            throw new Error(statusData.error ?? "Setup error");
          }
        } catch (e: unknown) {
          clearInterval(pollRef.current!);
          setSetupError(e instanceof Error ? e.message : "Status check failed");
          setSettingUp(false);
        }
      }, 3000);
    } catch (e: unknown) {
      setSetupError(e instanceof Error ? e.message : "Setup failed");
      setSettingUp(false);
    }
  }

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  function estimatedTime(docCount: number) {
    const mins = Math.max(1, Math.ceil((docCount / 100) * 2));
    return `${Math.max(1, mins - 1)}–${mins + 1} min`;
  }

  return (
    <div className="flex flex-col h-full overflow-auto">
      <PageHeader
        title="Semantic Auto-Setup"
        description="Add ELSER semantic search to any existing index in one click"
        breadcrumbs={[{ label: "Search" }, { label: "Semantic Setup" }]}
      />

      <div className="flex-1 p-6 space-y-6 max-w-3xl">
        {/* Step 1: Select index */}
        <section className="rounded-lg border bg-card p-5 space-y-4">
          <h2 className="font-semibold text-base flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">1</span>
            Select an Index
          </h2>

          {loadingIndices ? (
            <p className="text-sm text-muted-foreground">Loading indices…</p>
          ) : (
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="text-xs text-muted-foreground mb-1.5 block font-medium">
                  Available Indices
                </label>
                <select
                  value={selectedIndex}
                  onChange={(e) => {
                    setSelectedIndex(e.target.value);
                    setAnalysis(null);
                    setSetupComplete(false);
                    setSetupProgress(0);
                  }}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">— choose an index —</option>
                  {indices.map((idx) => (
                    <option key={idx.name} value={idx.name}>
                      {idx.name} ({idx.docCount.toLocaleString()} docs)
                    </option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleAnalyze}
                disabled={!selectedIndex || analyzing}
                className="px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors flex items-center gap-2"
              >
                {analyzing && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                Analyze Index
              </button>
            </div>
          )}

          {analysisError && (
            <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {analysisError}
            </div>
          )}
        </section>

        {/* Step 2: Analysis results */}
        {analysis && (
          <section className="rounded-lg border bg-card p-5 space-y-4">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">2</span>
              Analysis Results
            </h2>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground mb-1">Inference Endpoint</p>
                <p className="text-sm font-mono font-medium">{analysis.inferenceEndpoint}</p>
              </div>
              <div className="rounded-md bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground mb-1">Documents to Reindex</p>
                <p className="text-sm font-semibold">{analysis.docCount.toLocaleString()}</p>
              </div>
              <div className="rounded-md bg-muted/40 p-3 flex items-start gap-2">
                <Clock className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Estimated Time</p>
                  <p className="text-sm font-semibold">{estimatedTime(analysis.docCount)}</p>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                Recommended Fields
              </p>
              <div className="space-y-1.5">
                {analysis.fields.map((f) => (
                  <div key={f.name} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono">{f.name}</span>
                      <span className="text-xs text-muted-foreground">({f.type})</span>
                    </div>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        f.recommendation === "recommended"
                          ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                          : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                      }`}
                    >
                      {f.recommendation === "recommended" ? "Recommended" : "Optional"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Setup button */}
            {!setupComplete && (
              <div className="pt-1 space-y-3">
                <button
                  onClick={handleSetup}
                  disabled={settingUp}
                  className="w-full px-4 py-2.5 rounded-md bg-green-600 text-white text-sm font-medium disabled:opacity-50 hover:bg-green-700 transition-colors flex items-center justify-center gap-2"
                >
                  {settingUp ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Setting up semantic index…
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      Setup Semantic Index
                    </>
                  )}
                </button>

                {settingUp && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Reindexing with ELSER embeddings</span>
                      <span>{setupProgress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-green-500 transition-all duration-500 rounded-full"
                        style={{ width: `${setupProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {setupError && (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {setupError}
                  </div>
                )}
              </div>
            )}

            {/* Success */}
            {setupComplete && (
              <div className="rounded-md bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-green-800 dark:text-green-300">
                    Semantic index ready!
                  </p>
                  <p className="text-xs text-green-700 dark:text-green-400">
                    ELSER embeddings have been applied to <span className="font-mono font-medium">{selectedIndex}</span>.
                  </p>
                  <a
                    href="/search-lab"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400 hover:underline"
                  >
                    Test it in Search Lab
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Step 3: Existing semantic indices */}
        <section className="rounded-lg border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-muted text-muted-foreground text-xs flex items-center justify-center font-bold">3</span>
              Existing Semantic Indices
            </h2>
            <button
              onClick={fetchSemanticStatus}
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>

          {loadingStatus ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : semanticIndices.length === 0 ? (
            <p className="text-sm text-muted-foreground">No semantic indices configured yet.</p>
          ) : (
            <div className="space-y-2">
              {semanticIndices.map((si) => (
                <div key={si.name} className="flex items-center justify-between rounded-md border px-3 py-2.5">
                  <div>
                    <p className="text-sm font-mono font-medium">{si.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {si.semanticDocCount.toLocaleString()} / {si.docCount.toLocaleString()} docs indexed
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {si.status === "ready" && (
                      <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Ready
                      </span>
                    )}
                    {si.status === "indexing" && (
                      <span className="flex items-center gap-1 text-xs text-yellow-600 dark:text-yellow-400 font-medium">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        Indexing
                      </span>
                    )}
                    {si.status === "error" && (
                      <span className="flex items-center gap-1 text-xs text-destructive font-medium">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Error
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
