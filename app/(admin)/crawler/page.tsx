"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Globe, Play, Square, RefreshCw, ChevronDown, ChevronUp,
  CheckCircle2, XCircle, Loader2, AlertCircle, ExternalLink,
  Settings2, FileText,
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatNumber } from "@/lib/utils";
import type { CrawlJob } from "@/lib/crawler";

const STATUS_META: Record<CrawlJob["status"], { label: string; color: string; icon: React.ElementType }> = {
  pending:   { label: "Pending",   color: "bg-yellow-50 text-yellow-700 border-yellow-200", icon: Loader2 },
  running:   { label: "Running",   color: "bg-blue-50 text-blue-700 border-blue-200",       icon: Loader2 },
  completed: { label: "Completed", color: "bg-green-50 text-green-700 border-green-200",    icon: CheckCircle2 },
  failed:    { label: "Failed",    color: "bg-red-50 text-red-700 border-red-200",          icon: XCircle },
  stopped:   { label: "Stopped",   color: "bg-gray-50 text-gray-600 border-gray-200",       icon: Square },
};

function JobCard({ job, onStop, onSelect, selected }: {
  job: CrawlJob;
  onStop: (id: string) => void;
  onSelect: (id: string) => void;
  selected: boolean;
}) {
  const meta = STATUS_META[job.status];
  const Icon = meta.icon;
  const pct = job.config.maxPages > 0
    ? Math.min((job.pagesVisited / job.config.maxPages) * 100, 100)
    : 0;

  return (
    <div
      className={cn(
        "bg-white rounded-lg border cursor-pointer transition-all",
        selected ? "border-primary shadow-sm" : "hover:border-primary/40"
      )}
      onClick={() => onSelect(job.id)}
    >
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className="text-sm font-medium truncate">{job.config.seedUrl}</span>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-muted-foreground font-mono">{job.config.indexName}</span>
              <span className="text-muted-foreground/40">·</span>
              <span className="text-xs text-muted-foreground">
                {new Date(job.startedAt).toLocaleString()}
              </span>
            </div>
          </div>
          <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium flex items-center gap-1 shrink-0", meta.color)}>
            <Icon className={cn("w-3 h-3", job.status === "running" && "animate-spin")} />
            {meta.label}
          </span>
        </div>

        {/* Progress bar */}
        <div className="mt-3">
          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className={cn("h-full rounded-full transition-all", job.status === "completed" ? "bg-green-500" : "bg-primary")}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-1.5 text-xs text-muted-foreground">
            <span>{formatNumber(job.pagesIndexed)} indexed · {formatNumber(job.pagesVisited)} visited</span>
            <span>depth {job.config.maxDepth} · max {formatNumber(job.config.maxPages)}</span>
          </div>
        </div>

        {/* Current URL while running */}
        {job.status === "running" && job.currentUrl && (
          <p className="mt-2 text-xs text-muted-foreground truncate">
            <span className="text-blue-500">↻</span> {job.currentUrl}
          </p>
        )}

        {/* Errors */}
        {job.errors.length > 0 && (
          <p className="mt-1.5 text-xs text-orange-600">
            {job.errors.length} error{job.errors.length !== 1 ? "s" : ""}
          </p>
        )}
      </div>

      {job.status === "running" && (
        <div className="border-t px-4 py-2 flex justify-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs text-red-600 hover:text-red-700 hover:border-red-300"
            onClick={(e) => { e.stopPropagation(); onStop(job.id); }}
          >
            <Square className="w-3 h-3 mr-1" /> Stop
          </Button>
        </div>
      )}
    </div>
  );
}

function LogPanel({ job }: { job: CrawlJob }) {
  const logRef = useRef<HTMLDivElement>(null);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [job.log]);

  return (
    <div className="flex flex-col h-full">
      {/* Stats row */}
      <div className="grid grid-cols-4 gap-3 p-4 border-b">
        {[
          { label: "Indexed",  value: formatNumber(job.pagesIndexed), color: "text-green-600" },
          { label: "Visited",  value: formatNumber(job.pagesVisited), color: "text-blue-600" },
          { label: "Queued",   value: formatNumber(job.pagesQueued),  color: "text-purple-600" },
          { label: "Errors",   value: formatNumber(job.errors.length), color: job.errors.length > 0 ? "text-orange-600" : "text-muted-foreground" },
        ].map((s) => (
          <div key={s.label} className="text-center">
            <p className={cn("text-xl font-bold", s.color)}>{s.value}</p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Config summary */}
      <div className="px-4 py-2 border-b bg-muted/20 flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span>Index: <code className="text-foreground">{job.config.indexName}</code></span>
        <span>Depth: {job.config.maxDepth}</span>
        <span>Max pages: {job.config.maxPages}</span>
        <span>Delay: {job.config.delayMs}ms</span>
        {job.config.sameDomainOnly && <span>Same domain only</span>}
        {job.config.includePattern && <span>Include: <code>{job.config.includePattern}</code></span>}
        {job.config.excludePattern && <span>Exclude: <code>{job.config.excludePattern}</code></span>}
      </div>

      {/* Live log */}
      <div ref={logRef} className="flex-1 overflow-y-auto p-3 font-mono text-xs bg-gray-950 text-gray-300 space-y-0.5">
        {job.log.length === 0 ? (
          <p className="text-gray-500">No log entries yet…</p>
        ) : (
          job.log.map((line, i) => (
            <div
              key={i}
              className={cn(
                "leading-relaxed",
                line.includes("Error") || line.includes("error") ? "text-red-400" :
                line.includes("Done") ? "text-green-400" :
                line.includes("Created") ? "text-blue-400" :
                "text-gray-300"
              )}
            >
              {line}
            </div>
          ))
        )}
        {job.status === "running" && (
          <div className="text-blue-400 animate-pulse">▌</div>
        )}
      </div>

      {/* Errors panel */}
      {job.errors.length > 0 && (
        <div className="border-t">
          <button
            className="w-full flex items-center justify-between px-4 py-2 text-xs font-medium text-orange-700 bg-orange-50 hover:bg-orange-100"
            onClick={() => setShowErrors(!showErrors)}
          >
            <span>{job.errors.length} error{job.errors.length !== 1 ? "s" : ""}</span>
            {showErrors ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showErrors && (
            <div className="max-h-40 overflow-y-auto divide-y text-xs">
              {job.errors.slice(0, 50).map((e, i) => (
                <div key={i} className="px-4 py-2">
                  <p className="text-muted-foreground truncate font-mono">{e.url}</p>
                  <p className="text-red-600">{e.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CrawlerPage() {
  const [jobs, setJobs] = useState<CrawlJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state
  const [seedUrl, setSeedUrl] = useState("");
  const [indexName, setIndexName] = useState("");
  const [maxDepth, setMaxDepth] = useState(3);
  const [maxPages, setMaxPages] = useState(100);
  const [sameDomain, setSameDomain] = useState(true);
  const [delayMs, setDelayMs] = useState(300);
  const [includePattern, setIncludePattern] = useState("");
  const [excludePattern, setExcludePattern] = useState("");

  const selectedJob = jobs.find((j) => j.id === selectedId) ?? null;

  // Poll all running jobs
  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/crawler");
      if (res.ok) {
        const data: CrawlJob[] = await res.json();
        setJobs(data);
        if (!selectedId && data.length > 0) setSelectedId(data[0].id);
      }
    } catch { /* ignore */ }
  }, [selectedId]);

  // Poll selected running job more frequently
  const pollSelected = useCallback(async () => {
    if (!selectedId) return;
    try {
      const res = await fetch(`/api/crawler/${selectedId}`);
      if (res.ok) {
        const updated: CrawlJob = await res.json();
        setJobs((prev) => prev.map((j) => j.id === selectedId ? updated : j));
      }
    } catch { /* ignore */ }
  }, [selectedId]);

  useEffect(() => { refresh(); }, [refresh]);

  // Poll selected job every second if running
  useEffect(() => {
    if (!selectedJob || !["running", "pending"].includes(selectedJob.status)) return;
    const iv = setInterval(pollSelected, 1000);
    return () => clearInterval(iv);
  }, [selectedJob?.status, pollSelected]);

  // Auto-derive index name from URL
  function handleSeedUrlChange(val: string) {
    setSeedUrl(val);
    try {
      const u = new URL(val);
      setIndexName(`web-${u.hostname.replace(/\./g, "-")}`);
    } catch { /* ignore */ }
  }

  async function handleStart() {
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/crawler", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seedUrl, indexName, maxDepth, maxPages,
          sameDomainOnly: sameDomain, delayMs,
          includePattern: includePattern || undefined,
          excludePattern: excludePattern || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setFormError(data.error); return; }
      setJobs((prev) => [data, ...prev]);
      setSelectedId(data.id);
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStop(id: string) {
    await fetch(`/api/crawler/${id}`, { method: "DELETE" });
    await pollSelected();
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Web Crawler"
        description="Crawl any website and load the content into Elasticsearch"
        breadcrumbs={[{ label: "Administration" }, { label: "Web Crawler" }]}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
            <Button size="sm" onClick={() => setShowForm(true)}>
              <Play className="w-3.5 h-3.5 mr-1.5" /> New Crawl
            </Button>
          </div>
        }
      />

      <div className="flex flex-1 overflow-hidden">

        {/* Left: form + job list */}
        <div className="w-80 shrink-0 border-r flex flex-col overflow-hidden">

          {/* New crawl form */}
          {showForm && (
            <div className="border-b overflow-y-auto">
              <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">New Crawl</h3>
                {jobs.length > 0 && (
                  <button onClick={() => setShowForm(false)} className="text-muted-foreground hover:text-foreground text-lg leading-none">×</button>
                )}
              </div>

              <div className="px-4 pb-4 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Seed URL</label>
                  <Input
                    value={seedUrl}
                    onChange={(e) => handleSeedUrlChange(e.target.value)}
                    placeholder="https://example.com"
                    className="text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Index Name</label>
                  <Input
                    value={indexName}
                    onChange={(e) => setIndexName(e.target.value)}
                    placeholder="web-example-com"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Max Depth</label>
                    <Input type="number" min={1} max={10} value={maxDepth}
                      onChange={(e) => setMaxDepth(parseInt(e.target.value) || 3)} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Max Pages</label>
                    <Input type="number" min={1} max={5000} value={maxPages}
                      onChange={(e) => setMaxPages(parseInt(e.target.value) || 100)} />
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={sameDomain}
                    onChange={(e) => setSameDomain(e.target.checked)} className="rounded" />
                  <span className="text-sm">Same domain only</span>
                </label>

                {/* Advanced */}
                <button
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Advanced options
                  {showAdvanced ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>

                {showAdvanced && (
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Delay between requests (ms)</label>
                      <Input type="number" min={0} max={5000} step={100} value={delayMs}
                        onChange={(e) => setDelayMs(parseInt(e.target.value) || 0)} />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Include URL pattern (regex)</label>
                      <Input value={includePattern} onChange={(e) => setIncludePattern(e.target.value)}
                        placeholder="e.g. /docs/" className="font-mono text-xs" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Exclude URL pattern (regex)</label>
                      <Input value={excludePattern} onChange={(e) => setExcludePattern(e.target.value)}
                        placeholder="e.g. /login|/logout" className="font-mono text-xs" />
                    </div>
                  </div>
                )}

                {formError && (
                  <div className="flex items-center gap-2 text-destructive text-xs bg-destructive/10 px-3 py-2 rounded-lg">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {formError}
                  </div>
                )}

                <Button className="w-full" onClick={handleStart} disabled={submitting || !seedUrl || !indexName}>
                  {submitting
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Starting…</>
                    : <><Play className="w-4 h-4 mr-2" />Start Crawl</>}
                </Button>
              </div>
            </div>
          )}

          {/* Job list */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {!showForm && jobs.length === 0 && (
              <div className="text-center py-12 text-muted-foreground text-sm">
                <Globe className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No crawl jobs yet.
              </div>
            )}
            {jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                onStop={handleStop}
                onSelect={setSelectedId}
                selected={selectedId === job.id}
              />
            ))}
          </div>
        </div>

        {/* Right: log panel */}
        <div className="flex-1 overflow-hidden flex flex-col">
          {selectedJob ? (
            <>
              <div className="px-5 py-3 border-b flex items-center justify-between bg-white">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium truncate">{selectedJob.config.seedUrl}</span>
                  <a href={selectedJob.config.seedUrl} target="_blank" rel="noreferrer"
                    className="text-muted-foreground hover:text-foreground shrink-0">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                {selectedJob.completedAt && (
                  <span className="text-xs text-muted-foreground shrink-0">
                    Finished {new Date(selectedJob.completedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
              <div className="flex-1 overflow-hidden">
                <LogPanel job={selectedJob} />
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground p-8">
              <Globe className="w-12 h-12 mb-4 opacity-20" />
              <p className="font-medium">No crawl selected</p>
              <p className="text-sm mt-1">Start a new crawl or select a job from the list.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
