"use client";

import { useState, useEffect, useCallback } from "react";
import { BrainCircuit, Plus, Trash2, Play, AlertCircle, CheckCircle, ChevronDown } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// Endpoint shape from ES /_inference (flat array in ES 8.14+)
interface ESEndpoint {
  inference_id: string;
  task_type: string;
  service: string;
  service_settings?: Record<string, unknown>;
  metadata?: { display?: { name?: string; model_creator?: string }; heuristics?: { properties?: string[] } };
}

// Derive a readable category from the endpoint
function getCategory(ep: ESEndpoint): string {
  const props = ep.metadata?.heuristics?.properties ?? [];
  if (ep.inference_id.includes("rerank") || props.includes("rerank")) return "rerank";
  if (ep.inference_id.includes("elser") || ep.inference_id.includes("sparse")) return "sparse";
  if (ep.inference_id.includes("embed") || ep.inference_id.includes("e5") || ep.inference_id.includes("clip")) return "embedding";
  if (props.includes("chat_completion") || ep.inference_id.includes("chat_completion")) return "chat";
  if (ep.inference_id.includes("completion")) return "completion";
  return "embedding";
}

const CATEGORY_META: Record<string, { label: string; color: string; description: string }> = {
  embedding:  { label: "Text Embedding",   color: "bg-blue-50 text-blue-700",   description: "Dense vector for semantic search" },
  sparse:     { label: "Sparse Embedding", color: "bg-purple-50 text-purple-700", description: "ELSER sparse vector search" },
  rerank:     { label: "Re-rank",          color: "bg-green-50 text-green-700",  description: "Cross-encoder result re-ranking" },
  completion: { label: "Completion",       color: "bg-orange-50 text-orange-700", description: "LLM text completion" },
  chat:       { label: "Chat",             color: "bg-pink-50 text-pink-700",    description: "LLM chat completion" },
};

// Create form for custom endpoints
const SERVICES = ["elasticsearch", "openai", "cohere", "hugging_face", "azureopenai", "anthropic"];

export default function EmbeddingsPage() {
  const [endpoints, setEndpoints] = useState<ESEndpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testInput, setTestInput] = useState("");
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testRunning, setTestRunning] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [filterCat, setFilterCat] = useState<string>("all");
  const [showSystem, setShowSystem] = useState(false);

  // Create form
  const [form, setForm] = useState({ inference_id: "", task_type: "text_embedding", service: "elasticsearch", model_id: "", api_key: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/embeddings");
      if (res.ok) setEndpoints(await res.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const showStatus = (ok: boolean, msg: string) => {
    setStatus({ ok, msg }); setTimeout(() => setStatus(null), 4000);
  };

  async function createEndpoint() {
    const service_settings: Record<string, string> = { model_id: form.model_id };
    if (form.api_key) service_settings.api_key = form.api_key;
    const res = await fetch("/api/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inference_id: form.inference_id, task_type: form.task_type, service: form.service, service_settings }),
    });
    if (res.ok) { showStatus(true, "Endpoint created."); setCreating(false); load(); }
    else { const e = await res.json(); showStatus(false, e.error ?? "Failed."); }
  }

  async function deleteEndpoint(ep: ESEndpoint) {
    if (!confirm(`Delete endpoint "${ep.inference_id}"?`)) return;
    await fetch("/api/embeddings", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inference_id: ep.inference_id, task_type: ep.task_type }),
    });
    load();
  }

  async function runTest(ep: ESEndpoint) {
    setTestRunning(true); setTestResult(null);
    const res = await fetch("/api/embeddings/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inference_id: ep.inference_id, task_type: ep.task_type, input: testInput || "The quick brown fox" }),
    });
    const data = await res.json();
    setTestResult(JSON.stringify(data, null, 2).slice(0, 1200));
    setTestRunning(false);
  }

  // Split into user-created (no leading dot) vs system/built-in
  const userEndpoints = endpoints.filter(ep => !ep.inference_id.startsWith("."));
  const systemEndpoints = endpoints.filter(ep => ep.inference_id.startsWith("."));
  const categories = ["all", ...Object.keys(CATEGORY_META)];

  function filterEndpoints(list: ESEndpoint[]) {
    if (filterCat === "all") return list;
    return list.filter(ep => getCategory(ep) === filterCat);
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Embedding Framework"
        description="Manage inference endpoints for semantic search, re-ranking, and completions"
        breadcrumbs={[{ label: "Intelligence" }, { label: "Embedding Framework" }]}
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1.5",
                status.ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.ok ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
            <Button size="sm" onClick={() => setCreating(!creating)}>
              <Plus className="w-3.5 h-3.5 mr-1.5" /> New Endpoint
            </Button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-5 max-w-5xl">

        {/* Create form */}
        {creating && (
          <div className="bg-white rounded-lg border p-5 space-y-4">
            <h3 className="text-sm font-semibold">Create Custom Endpoint</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Endpoint ID</label>
                <Input value={form.inference_id} onChange={e => setForm({...form, inference_id: e.target.value})} placeholder="my-embeddings" className="font-mono" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Task Type</label>
                <select className="w-full border rounded-md px-2 py-1.5 text-sm bg-white"
                  value={form.task_type} onChange={e => setForm({...form, task_type: e.target.value})}>
                  <option value="text_embedding">text_embedding</option>
                  <option value="sparse_embedding">sparse_embedding</option>
                  <option value="rerank">rerank</option>
                  <option value="completion">completion</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Service</label>
                <select className="w-full border rounded-md px-2 py-1.5 text-sm bg-white"
                  value={form.service} onChange={e => setForm({...form, service: e.target.value})}>
                  {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Model ID</label>
                <Input value={form.model_id} onChange={e => setForm({...form, model_id: e.target.value})} placeholder=".elser-2-elasticsearch" className="font-mono" />
              </div>
              <div className="col-span-2 space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">API Key (if required)</label>
                <Input type="password" value={form.api_key} onChange={e => setForm({...form, api_key: e.target.value})} placeholder="Leave blank for built-in Elasticsearch models" />
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={createEndpoint} disabled={!form.inference_id || !form.model_id}>Create</Button>
              <Button size="sm" variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </div>
        )}

        {/* Filter bar */}
        {!loading && endpoints.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {categories.map(cat => (
              <button key={cat} onClick={() => setFilterCat(cat)}
                className={cn("px-3 py-1 rounded-full text-xs font-medium border transition-colors capitalize",
                  filterCat === cat ? "bg-primary text-primary-foreground border-primary" : "bg-white hover:bg-accent border-border")}>
                {cat}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
              <input type="checkbox" checked={showSystem} onChange={e => setShowSystem(e.target.checked)} />
              Show built-in ({systemEndpoints.length})
            </label>
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
            <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Loading inference endpoints…</p>
          </div>
        ) : (
          <>
            {/* User endpoints */}
            {filterEndpoints(userEndpoints).length === 0 && filterEndpoints(systemEndpoints).length === 0 && !showSystem ? (
              <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
                <BrainCircuit className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No custom inference endpoints</p>
                <p className="text-sm mt-1">Create an endpoint or enable &ldquo;Show built-in&rdquo; to see Elastic-managed models.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {/* User created */}
                {filterEndpoints(userEndpoints).map(ep => (
                  <EndpointRow key={ep.inference_id} ep={ep}
                    isTestOpen={testingId === ep.inference_id}
                    onToggleTest={() => setTestingId(testingId === ep.inference_id ? null : ep.inference_id)}
                    testInput={testInput} onTestInputChange={setTestInput}
                    onRunTest={() => runTest(ep)} testRunning={testRunning} testResult={testResult}
                    onDelete={() => deleteEndpoint(ep)} canDelete={true} />
                ))}

                {/* System endpoints */}
                {showSystem && filterEndpoints(systemEndpoints).length > 0 && (
                  <>
                    <div className="flex items-center gap-3 pt-2">
                      <div className="h-px flex-1 bg-border" />
                      <span className="text-xs text-muted-foreground">Built-in Elastic endpoints</span>
                      <div className="h-px flex-1 bg-border" />
                    </div>
                    {filterEndpoints(systemEndpoints).map(ep => (
                      <EndpointRow key={ep.inference_id} ep={ep}
                        isTestOpen={testingId === ep.inference_id}
                        onToggleTest={() => setTestingId(testingId === ep.inference_id ? null : ep.inference_id)}
                        testInput={testInput} onTestInputChange={setTestInput}
                        onRunTest={() => runTest(ep)} testRunning={testRunning} testResult={testResult}
                        onDelete={() => deleteEndpoint(ep)} canDelete={false} />
                    ))}
                  </>
                )}
              </div>
            )}
          </>
        )}

        <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-4 text-xs text-blue-800 space-y-1">
          <p className="font-semibold">Using endpoints in search</p>
          <p>Go to <strong>Schema Manager</strong>, set a field type to <code className="font-mono bg-blue-100 px-1 rounded">semantic_text</code>, and pick an embedding endpoint. The search API will automatically use that field for semantic queries.</p>
        </div>
      </div>
    </div>
  );
}

function EndpointRow({ ep, isTestOpen, onToggleTest, testInput, onTestInputChange, onRunTest, testRunning, testResult, onDelete, canDelete }: {
  ep: ESEndpoint; isTestOpen: boolean;
  onToggleTest: () => void; testInput: string; onTestInputChange: (v: string) => void;
  onRunTest: () => void; testRunning: boolean; testResult: string | null;
  onDelete: () => void; canDelete: boolean;
}) {
  const cat = getCategory(ep);
  const meta = CATEGORY_META[cat] ?? CATEGORY_META.embedding;
  const displayName = ep.metadata?.display?.name ?? ep.inference_id;
  const creator = ep.metadata?.display?.model_creator ?? ep.service;
  const modelId = String(ep.service_settings?.model_id ?? "");

  return (
    <div className="bg-white rounded-lg border overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <BrainCircuit className="w-4 h-4 text-muted-foreground shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium truncate">{displayName}</span>
            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium shrink-0", meta.color)}>{meta.label}</span>
          </div>
          <div className="text-xs text-muted-foreground font-mono truncate">
            {ep.inference_id} {modelId && modelId !== ep.inference_id && `· ${modelId}`} · {creator}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button size="sm" variant="outline" onClick={onToggleTest} className="h-7 text-xs">
            <Play className="w-3 h-3 mr-1" /> Test
          </Button>
          {canDelete && (
            <button onClick={onDelete} className="p-1.5 hover:bg-destructive/10 rounded" title="Delete">
              <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
            </button>
          )}
        </div>
      </div>

      {isTestOpen && (
        <div className="border-t p-4 bg-muted/10 space-y-2">
          <div className="flex gap-2">
            <Input value={testInput} onChange={e => onTestInputChange(e.target.value)}
              placeholder="Enter text to run inference…" className="flex-1 text-sm" />
            <Button size="sm" onClick={onRunTest} disabled={testRunning}>
              {testRunning ? "Running…" : "Run"}
            </Button>
          </div>
          {testResult && (
            <pre className="text-xs font-mono bg-gray-950 text-green-400 rounded-md p-3 max-h-40 overflow-auto whitespace-pre-wrap">
              {testResult}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
