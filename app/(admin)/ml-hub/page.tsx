"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Cpu,
  Download,
  Copy,
  Check,
  AlertTriangle,
  Info,
  ChevronDown,
  ChevronUp,
  Search,
  RefreshCw,
  Sparkles,
  Tag,
  Zap,
  Brain,
} from "lucide-react";

type CuratedModel = {
  id: string;
  name: string;
  task: string;
  vendor: string;
  tier: "free" | "platinum" | "enterprise";
  description: string;
  huggingFace: string | null;
  elandCmd: string | null;
  memoryGB: number;
  tags: string[];
};

type DeployedModel = {
  id: string;
  type: string;
  task: string;
  createdAt: string;
  estimatedMemoryUsage?: number;
};

const TASK_LABELS: Record<string, string> = {
  ner: "NER",
  text_embedding: "Embedding",
  sparse_embedding: "Sparse Embedding",
  rerank: "Reranking",
  zero_shot_classification: "Zero-Shot Classification",
  text_classification: "Classification",
  fill_mask: "Fill Mask",
  question_answering: "QA",
};

const TASK_COLORS: Record<string, string> = {
  ner: "bg-purple-100 text-purple-800",
  text_embedding: "bg-blue-100 text-blue-800",
  sparse_embedding: "bg-cyan-100 text-cyan-800",
  rerank: "bg-orange-100 text-orange-800",
  zero_shot_classification: "bg-green-100 text-green-800",
  text_classification: "bg-teal-100 text-teal-800",
};

const TIER_COLORS: Record<string, string> = {
  free: "bg-gray-100 text-gray-700",
  platinum: "bg-violet-100 text-violet-700",
  enterprise: "bg-amber-100 text-amber-800",
};

export default function MLHubPage() {
  const [catalog, setCatalog] = useState<CuratedModel[]>([]);
  const [deployed, setDeployed] = useState<DeployedModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [deployedLoading, setDeployedLoading] = useState(false);
  const [deployedError, setDeployedError] = useState<string | null>(null);
  const [tab, setTab] = useState<"catalog" | "deployed">("catalog");
  const [search, setSearch] = useState("");
  const [taskFilter, setTaskFilter] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [cloudId, setCloudId] = useState("$CLOUD_ID");

  useEffect(() => {
    fetch("/api/ml-models?view=catalog")
      .then((r) => r.json())
      .then((data) => {
        setCatalog(data);
        setLoading(false);
      });
  }, []);

  function loadDeployed() {
    setDeployedLoading(true);
    setDeployedError(null);
    fetch("/api/ml-models?view=deployed")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setDeployedError(data.error);
        else setDeployed(data);
        setDeployedLoading(false);
      })
      .catch((e) => {
        setDeployedError(String(e));
        setDeployedLoading(false);
      });
  }

  useEffect(() => {
    if (tab === "deployed") loadDeployed();
  }, [tab]);

  function copyCmd(model: CuratedModel) {
    if (!model.elandCmd) return;
    const cmd = model.elandCmd.replace("$CLOUD_ID", cloudId);
    navigator.clipboard.writeText(cmd);
    setCopied(model.id);
    setTimeout(() => setCopied(null), 2000);
  }

  const tasks = ["all", ...Array.from(new Set(catalog.map((m) => m.task)))];

  const filtered = catalog.filter((m) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.description.toLowerCase().includes(q) ||
      m.tags.some((t) => t.includes(q));
    const matchTask = taskFilter === "all" || m.task === taskFilter;
    return matchSearch && matchTask;
  });

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="ML Model Hub"
        description="Curated NLP models for Elasticsearch — NER, reranking, zero-shot classification, and embeddings"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "ML Model Hub" }]}
        actions={
          <Button variant="outline" size="sm" asChild>
            <a
              href="https://huggingface.co/models?library=elasticsearch"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Brain className="w-3.5 h-3.5 mr-1.5" />
              Browse HuggingFace
            </a>
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Tier warning banner */}
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <span className="font-semibold text-amber-800">License Requirements: </span>
            <span className="text-amber-700">
              All NLP model inference requires <strong>Platinum</strong> or higher. Elastic Rerank
              requires <strong>Enterprise</strong> on self-managed clusters. ELSER and E5 are
              available via Elastic's built-in model download (no Eland needed).
            </span>
          </div>
        </div>

        {/* Eland config */}
        <div className="bg-muted/40 border rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-primary" />
            <span className="font-medium text-sm">Eland Import Configuration</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Set your Cloud ID below to pre-fill Eland import commands. Only TorchScript import is
            supported (not ONNX). Install with{" "}
            <code className="bg-muted px-1 rounded">pip install eland[pytorch]</code>
          </p>
          <div className="flex gap-2">
            <Input
              className="font-mono text-xs h-8 max-w-xs"
              value={cloudId}
              onChange={(e) => setCloudId(e.target.value)}
              placeholder="cluster-name:dXMtZWFzdC0..."
            />
            <span className="text-xs text-muted-foreground self-center">Cloud ID (optional)</span>
          </div>
        </div>

        {/* Tab bar */}
        <div className="flex gap-1 border-b">
          {(["catalog", "deployed"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                tab === t
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t === "catalog" ? "Model Catalog" : "Deployed Models"}
            </button>
          ))}
        </div>

        {tab === "catalog" && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex gap-3 flex-wrap items-center">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8 h-8 text-sm w-56"
                  placeholder="Search models..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="flex gap-1 flex-wrap">
                {tasks.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTaskFilter(t)}
                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                      taskFilter === t
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {t === "all" ? "All Tasks" : TASK_LABELS[t] ?? t}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="text-sm text-muted-foreground py-8 text-center">Loading catalog...</div>
            ) : (
              <div className="grid gap-3">
                {filtered.map((model) => (
                  <div
                    key={model.id}
                    className="border rounded-lg bg-background overflow-hidden"
                  >
                    <div
                      className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30"
                      onClick={() => setExpanded(expanded === model.id ? null : model.id)}
                    >
                      <Cpu className="w-4 h-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{model.name}</span>
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                              TASK_COLORS[model.task] ?? "bg-gray-100 text-gray-700"
                            }`}
                          >
                            {TASK_LABELS[model.task] ?? model.task}
                          </span>
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                              TIER_COLORS[model.tier]
                            }`}
                          >
                            {model.tier.charAt(0).toUpperCase() + model.tier.slice(1)}
                          </span>
                          {model.elandCmd === null && (
                            <span className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded font-medium">
                              Built-in
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {model.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-xs text-muted-foreground">{model.memoryGB} GB RAM</span>
                        {expanded === model.id ? (
                          <ChevronUp className="w-4 h-4 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-muted-foreground" />
                        )}
                      </div>
                    </div>

                    {expanded === model.id && (
                      <div className="border-t px-4 py-4 space-y-4 bg-muted/20">
                        {/* Tags */}
                        <div className="flex flex-wrap gap-1.5">
                          {model.tags.map((t) => (
                            <span
                              key={t}
                              className="flex items-center gap-1 text-xs bg-background border rounded px-2 py-0.5"
                            >
                              <Tag className="w-3 h-3 text-muted-foreground" />
                              {t}
                            </span>
                          ))}
                        </div>

                        {/* Vendor + HF link */}
                        <div className="text-xs text-muted-foreground">
                          <span className="font-medium">Vendor:</span> {model.vendor}
                          {model.huggingFace && (
                            <>
                              {" · "}
                              <a
                                href={`https://huggingface.co/${model.huggingFace}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary hover:underline"
                              >
                                View on HuggingFace ↗
                              </a>
                            </>
                          )}
                        </div>

                        {/* Eland command */}
                        {model.elandCmd ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium">Eland Import Command</span>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-xs"
                                onClick={() => copyCmd(model)}
                              >
                                {copied === model.id ? (
                                  <Check className="w-3.5 h-3.5 mr-1 text-green-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 mr-1" />
                                )}
                                {copied === model.id ? "Copied!" : "Copy Command"}
                              </Button>
                            </div>
                            <pre className="bg-zinc-900 text-zinc-100 text-xs p-3 rounded-md overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                              {model.elandCmd.replace("$CLOUD_ID", cloudId)}
                            </pre>
                            <p className="text-xs text-muted-foreground">
                              <Info className="w-3 h-3 inline mr-1" />
                              The <code className="bg-muted px-1 rounded">--start</code> flag
                              deploys immediately. Remove it to import without allocating.
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-start gap-2 bg-green-50 border border-green-200 rounded p-3">
                            <Sparkles className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
                            <div className="text-xs text-green-800">
                              <strong>Built-in model.</strong> Download directly from Kibana →
                              Machine Learning → Trained Models, or via the Elasticsearch{" "}
                              <code className="bg-green-100 px-1 rounded">
                                PUT _ml/trained_models/{model.id}/definition/0
                              </code>{" "}
                              endpoint. No Eland needed.
                            </div>
                          </div>
                        )}

                        {/* Memory requirement */}
                        <div className="flex items-center gap-2 text-xs text-muted-foreground border-t pt-3">
                          <Zap className="w-3.5 h-3.5" />
                          <span>
                            Requires ~{model.memoryGB} GB dedicated ML node RAM.
                            {model.memoryGB >= 4 &&
                              " Consider a dedicated ML node with at least 8 GB to run alongside ELSER."}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "deployed" && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <p className="text-sm text-muted-foreground">
                Models currently loaded in your Elasticsearch cluster.
              </p>
              <Button variant="outline" size="sm" onClick={loadDeployed} disabled={deployedLoading}>
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${deployedLoading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </div>

            {deployedLoading && (
              <div className="text-sm text-muted-foreground py-8 text-center">
                Querying ML trained models API...
              </div>
            )}

            {deployedError && (
              <div className="bg-red-50 border border-red-200 rounded p-4 text-sm text-red-700">
                <AlertTriangle className="w-4 h-4 inline mr-1" />
                {deployedError.includes("license")
                  ? "ML inference requires Platinum license or higher."
                  : deployedError}
              </div>
            )}

            {!deployedLoading && !deployedError && deployed.length === 0 && (
              <div className="py-12 text-center text-muted-foreground text-sm">
                No trained models found. Import a model from the catalog using the Eland commands above.
              </div>
            )}

            {deployed.length > 0 && (
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium text-xs">Model ID</th>
                      <th className="text-left px-4 py-2 font-medium text-xs">Task</th>
                      <th className="text-left px-4 py-2 font-medium text-xs">Type</th>
                      <th className="text-left px-4 py-2 font-medium text-xs">Memory</th>
                      <th className="text-left px-4 py-2 font-medium text-xs">Imported</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deployed.map((m, i) => (
                      <tr key={m.id} className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                        <td className="px-4 py-2 font-mono text-xs">{m.id}</td>
                        <td className="px-4 py-2">
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                              TASK_COLORS[m.task] ?? "bg-gray-100 text-gray-700"
                            }`}
                          >
                            {TASK_LABELS[m.task] ?? m.task}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-xs text-muted-foreground">{m.type}</td>
                        <td className="px-4 py-2 text-xs text-muted-foreground">
                          {m.estimatedMemoryUsage
                            ? `${(m.estimatedMemoryUsage / 1e9).toFixed(1)} GB`
                            : "—"}
                        </td>
                        <td className="px-4 py-2 text-xs text-muted-foreground">
                          {m.createdAt ? new Date(m.createdAt).toLocaleDateString() : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
