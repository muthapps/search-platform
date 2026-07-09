"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Workflow, Plus, Trash2, GripVertical, ChevronDown, ChevronRight,
  CheckCircle, AlertCircle, ToggleLeft, ToggleRight, Play, ExternalLink,
  Lightbulb, ArrowRight, Sparkles, BookOpen
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SearchPipeline, PipelineStage, PipelineStageType } from "@/types";

const STAGE_TYPES: {
  type: PipelineStageType; label: string; description: string;
  color: string; icon: string; sampleConfig: Record<string, unknown>
}[] = [
  { type: "query_rewrite",  label: "Query Rewrite",  icon: "✏️",
    description: "Normalize, expand, or transform the incoming query string",
    color: "bg-blue-50 text-blue-700 border-blue-200",
    sampleConfig: { lowercase: true, strip_special_chars: true, expand_abbreviations: { "dr": "doctor", "md": "medical doctor", "np": "nurse practitioner" } } },
  { type: "synonym_expand", label: "Synonym Expand", icon: "🔀",
    description: "Expand query terms using your ontology synonym groups",
    color: "bg-purple-50 text-purple-700 border-purple-200",
    sampleConfig: { ontology_index: ".platform-ontology", apply_to_index: "healthcare-providers", bidirectional: true } },
  { type: "filter_inject",  label: "Filter Inject",  icon: "🔒",
    description: "Inject mandatory filters (active records, tenant, date range…)",
    color: "bg-orange-50 text-orange-700 border-orange-200",
    sampleConfig: { filters: [{ term: { status: "active" } }, { term: { acceptingPatients: true } }] } },
  { type: "boost_function", label: "Boost Function", icon: "📈",
    description: "Re-weight results with popularity, recency, or custom field boosts",
    color: "bg-yellow-50 text-yellow-700 border-yellow-200",
    sampleConfig: { function_score: { field_value_factor: { field: "popularityScore", factor: 1.2, modifier: "sqrt", missing: 1 }, boost_mode: "multiply" } } },
  { type: "rerank",         label: "Re-rank",         icon: "🧠",
    description: "Use a cross-encoder model to semantically reorder top results",
    color: "bg-green-50 text-green-700 border-green-200",
    sampleConfig: { inference_id: ".rerank-v1-elasticsearch", top_n: 10, return_documents: true } },
  { type: "result_filter",  label: "Result Filter",   icon: "🧹",
    description: "Post-processing: deduplicate, trim fields, or apply minimum score",
    color: "bg-red-50 text-red-700 border-red-200",
    sampleConfig: { deduplicate_on: "npi", include_fields: ["name", "specialties", "location", "acceptingPatients"], min_score: 0.3 } },
  { type: "custom",         label: "Custom",          icon: "⚙️",
    description: "Arbitrary JSON config passed through to the search handler",
    color: "bg-gray-50 text-gray-700 border-gray-200",
    sampleConfig: { description: "Add your custom config here" } },
];

const EXAMPLE_PIPELINE: Omit<SearchPipeline, "id"> = {
  name: "Healthcare Provider Search",
  indexName: "web-www-fideliscare-org",
  active: true,
  stages: [
    { id: "s1", type: "query_rewrite",  name: "Normalize Query", enabled: true,
      config: { lowercase: true, strip_special_chars: true, expand_abbreviations: { "dr": "doctor", "md": "medical doctor", "np": "nurse practitioner", "pa": "physician assistant", "er": "emergency room", "icu": "intensive care" } } },
    { id: "s2", type: "synonym_expand", name: "Healthcare Synonyms", enabled: true,
      config: { ontology_index: ".platform-ontology", bidirectional: true, groups: ["Doctor titles", "Accepting patients", "Primary care", "Mental health"] } },
    { id: "s3", type: "filter_inject",  name: "Active Providers Only", enabled: true,
      config: { filters: [{ term: { status: "active" } }], inject_geo: true, geo_field: "location" } },
    { id: "s4", type: "boost_function", name: "Boost Accepting + Popular", enabled: true,
      config: { functions: [{ filter: { term: { acceptingPatients: true } }, weight: 2 }, { field_value_factor: { field: "ratingScore", factor: 1.1, modifier: "sqrt", missing: 1 } }], boost_mode: "multiply" } },
    { id: "s5", type: "rerank",         name: "Semantic Re-rank", enabled: true,
      config: { inference_id: ".rerank-v1-elasticsearch", top_n: 20, return_documents: true } },
    { id: "s6", type: "result_filter",  name: "Deduplicate & Trim", enabled: true,
      config: { deduplicate_on: "npi", include_fields: ["name", "specialties", "location", "acceptingPatients", "ratingScore"], min_score: 0.2 } },
  ],
};

function simulateStage(stage: PipelineStage, query: string, cfg: Record<string, unknown>): { output: string; note: string } {
  switch (stage.type) {
    case "query_rewrite": {
      let q = cfg.lowercase ? query.toLowerCase() : query;
      q = cfg.strip_special_chars ? q.replace(/[^\w\s]/g, "") : q;
      const abbr = (cfg.expand_abbreviations ?? {}) as Record<string, string>;
      const expanded: string[] = [];
      for (const [short, full] of Object.entries(abbr)) {
        if (q.split(/\s+/).some(w => w === short)) {
          q = q.replace(new RegExp(`\\b${short}\\b`, "gi"), full);
          expanded.push(`${short} → ${full}`);
        }
      }
      return { output: q, note: expanded.length ? `Expanded: ${expanded.join(", ")}` : "Normalized (no abbreviations matched)" };
    }
    case "synonym_expand": {
      const groups = (cfg.groups as string[]) ?? [];
      return { output: query, note: `+Synonym groups: ${groups.length > 0 ? groups.slice(0, 3).join(", ") + (groups.length > 3 ? ` +${groups.length - 3} more` : "") : "all configured groups"}` };
    }
    case "filter_inject": {
      const filters = (cfg.filters as Record<string, unknown>[]) ?? [];
      const desc = filters.map(f => { const [k, v] = Object.entries(f)[0]; return `${k}=${JSON.stringify(v)}`; }).join(", ");
      return { output: query, note: `Filters injected: ${desc || "none"}` };
    }
    case "boost_function": {
      const functions = cfg.functions as Record<string, unknown>[] | undefined;
      const note = functions
        ? `${functions.length} boost function(s) applied to result scores`
        : "field_value_factor boost applied";
      return { output: query, note };
    }
    case "rerank": {
      const topN = (cfg.top_n as number) ?? 10;
      return { output: query, note: `Cross-encoder will semantically reorder top ${topN} results` };
    }
    case "result_filter": {
      const minScore = cfg.min_score ?? 0;
      const dedup = cfg.deduplicate_on ? `dedup on "${cfg.deduplicate_on}"` : "";
      return { output: query, note: `min_score=${minScore}${dedup ? ", " + dedup : ""}` };
    }
    default:
      return { output: query, note: "Custom stage applied" };
  }
}

function StageCard({ stage, index, onRemove, onChange }: {
  stage: PipelineStage; index: number;
  onRemove: () => void; onChange: (s: PipelineStage) => void;
}) {
  const [open, setOpen] = useState(false);
  const meta = STAGE_TYPES.find(t => t.type === stage.type) ?? STAGE_TYPES[6];
  const cfg = typeof stage.config === "object" ? stage.config ?? {} : {};

  return (
    <div className={cn("rounded-xl border bg-white overflow-hidden shadow-sm transition-all", !stage.enabled && "opacity-50")}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <GripVertical className="w-4 h-4 text-muted-foreground/40 shrink-0 cursor-grab" />
        <span className="text-xs font-bold text-muted-foreground/50 w-4 shrink-0">{index + 1}</span>
        <span className="text-base shrink-0">{meta.icon}</span>
        <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium shrink-0", meta.color)}>{meta.label}</span>
        <span className="text-sm text-muted-foreground flex-1 truncate">{stage.name || meta.description}</span>
        <button onClick={() => onChange({ ...stage, enabled: !stage.enabled })} className="p-1 hover:bg-muted rounded shrink-0">
          {stage.enabled ? <ToggleRight className="w-4 h-4 text-primary" /> : <ToggleLeft className="w-4 h-4 text-muted-foreground" />}
        </button>
        <button onClick={() => setOpen(!open)} className="p-1 hover:bg-muted rounded shrink-0">
          {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
        <button onClick={onRemove} className="p-1 hover:bg-destructive/10 rounded shrink-0">
          <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
        </button>
      </div>

      {!open && Object.keys(cfg).length > 0 && (
        <div className="px-10 pb-2">
          <p className="text-xs text-muted-foreground font-mono truncate">
            {Object.entries(cfg).slice(0, 2).map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 30)}`).join(" · ")}
          </p>
        </div>
      )}

      {open && (
        <div className="border-t p-3 space-y-2 bg-muted/10">
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground font-medium">Stage Name</label>
            <Input value={stage.name} onChange={e => onChange({ ...stage, name: e.target.value })}
              placeholder={meta.label} className="text-xs h-7" />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-muted-foreground font-medium">Configuration (JSON)</label>
            <textarea
              value={typeof stage.config === "string" ? stage.config : JSON.stringify(stage.config ?? {}, null, 2)}
              onChange={e => { try { onChange({ ...stage, config: JSON.parse(e.target.value) }); } catch { onChange({ ...stage, config: e.target.value as unknown as Record<string, unknown> }); } }}
              className="w-full font-mono text-xs border rounded p-2 bg-gray-950 text-green-400 h-28 resize-none focus:outline-none"
            />
          </div>
          <p className="text-xs text-muted-foreground italic">{meta.description}</p>
        </div>
      )}
    </div>
  );
}

export default function PipelinePage() {
  const [pipelines, setPipelines] = useState<SearchPipeline[]>([]);
  const [selected, setSelected] = useState<SearchPipeline | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const [editName, setEditName] = useState("New Pipeline");
  const [editIndex, setEditIndex] = useState("");
  const [editStages, setEditStages] = useState<PipelineStage[]>([]);
  const [editActive, setEditActive] = useState(false);
  const [addingStage, setAddingStage] = useState(false);
  const [traceQuery, setTraceQuery] = useState("primary care doctor accepting patients");

  const showStatus = (type: "success" | "error", msg: string) => {
    setStatus({ type, msg }); setTimeout(() => setStatus(null), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/pipeline");
      if (res.ok) setPipelines(await res.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function selectPipeline(p: SearchPipeline) {
    setSelected(p); setEditName(p.name); setEditIndex(p.indexName);
    setEditStages([...p.stages]); setEditActive(p.active ?? false);
  }

  function newPipeline() {
    setSelected(null); setEditName("New Pipeline"); setEditIndex("");
    setEditStages([]); setEditActive(false);
  }

  function loadExample() {
    setSelected(null);
    setEditName(EXAMPLE_PIPELINE.name);
    setEditIndex(EXAMPLE_PIPELINE.indexName);
    setEditStages(EXAMPLE_PIPELINE.stages.map(s => ({ ...s, id: crypto.randomUUID() })));
    setEditActive(EXAMPLE_PIPELINE.active ?? true);
    setTraceQuery("primary care doctor accepting patients");
  }

  async function savePipeline() {
    setSaving(true);
    const p: SearchPipeline = { id: selected?.id ?? crypto.randomUUID(), name: editName, indexName: editIndex, stages: editStages, active: editActive };
    try {
      const res = await fetch("/api/pipeline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
      if (res.ok) { showStatus("success", "Pipeline saved."); setSelected(p); load(); }
      else showStatus("error", "Save failed.");
    } finally { setSaving(false); }
  }

  async function deletePipeline(id: string) {
    await fetch("/api/pipeline", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    if (selected?.id === id) setSelected(null);
    load();
  }

  function addStage(type: PipelineStageType) {
    const meta = STAGE_TYPES.find(t => t.type === type)!;
    setEditStages(prev => [...prev, { id: crypto.randomUUID(), type, name: meta.label, enabled: true, config: meta.sampleConfig }]);
    setAddingStage(false);
  }

  const enabledStages = editStages.filter(s => s.enabled);
  const traceSteps = (() => {
    let current = traceQuery;
    return enabledStages.map(stage => {
      const cfg = typeof stage.config === "object" ? (stage.config ?? {}) : {};
      const result = simulateStage(stage, current, cfg);
      const prev = current;
      current = result.output;
      return { stage, ...result, prev };
    });
  })();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Pipeline Studio"
        description="Build ordered search pipelines — wire stages together and preview their effect before going live"
        breadcrumbs={[{ label: "Pipeline" }, { label: "Pipeline Studio" }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1",
                status.type === "success" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.type === "success" ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
            {editIndex && (
              <a href={`/providers?index=${encodeURIComponent(editIndex)}`} target="_blank" rel="noopener noreferrer">
                <Button size="sm" variant="outline" className="text-primary border-primary hover:bg-primary hover:text-white">
                  <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Test in Search
                </Button>
              </a>
            )}
            <Button size="sm" variant="outline" onClick={newPipeline}><Plus className="w-3.5 h-3.5 mr-1.5" /> New</Button>
          </div>
        }
      />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <div className="w-56 border-r bg-muted/20 flex flex-col shrink-0 overflow-y-auto">
          <div className="p-3 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Pipelines</p>
          </div>
          <button onClick={loadExample}
            className="flex items-center gap-2 px-3 py-2.5 text-left border-b hover:bg-accent text-xs text-primary font-medium">
            <Lightbulb className="w-3.5 h-3.5 shrink-0" /> Load Healthcare Example
          </button>
          {loading ? <div className="p-4 text-xs text-center text-muted-foreground">Loading…</div>
            : pipelines.length === 0
              ? <div className="p-4 text-xs text-center text-muted-foreground">No pipelines yet. Load the example or create one.</div>
              : pipelines.map(p => (
                <div key={p.id} onClick={() => selectPipeline(p)}
                  className={cn("group flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-accent border-b",
                    selected?.id === p.id && "bg-primary/5 border-l-2 border-l-primary")}>
                  <div className="overflow-hidden flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium truncate">{p.name}</p>
                      {p.active && <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" title="Active" />}
                    </div>
                    <p className="text-xs text-muted-foreground font-mono truncate">{p.indexName}</p>
                    <p className="text-xs text-muted-foreground">{p.stages.length} stages</p>
                  </div>
                  <button onClick={e => { e.stopPropagation(); deletePipeline(p.id); }}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/10 rounded shrink-0">
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
        </div>

        {/* Editor */}
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 overflow-y-auto p-5 space-y-4 min-w-0">

            {/* Guideline */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex gap-3">
              <BookOpen className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
              <div className="text-xs space-y-1">
                <p className="font-semibold text-blue-800">How pipelines connect to search</p>
                <p className="text-blue-700">
                  Mark a pipeline <strong>Active</strong> and it applies automatically to all searches on its target index.
                  Stages run in order — query transformation stages (Rewrite, Synonyms, Filters) change what Elasticsearch receives;
                  result stages (Boost, Re-rank, Result Filter) shape what comes back.
                  Use <strong>Query Trace</strong> on the right to see exactly what changes at each step, then click <strong>Test in Search</strong> to see live results.
                </p>
              </div>
            </div>

            {/* Pipeline header */}
            <div className="bg-white rounded-xl border p-4 space-y-3 shadow-sm">
              <div className="flex gap-3 items-end flex-wrap">
                <div className="space-y-1.5 flex-1 min-w-40">
                  <label className="text-xs font-medium text-muted-foreground">Pipeline Name</label>
                  <Input value={editName} onChange={e => setEditName(e.target.value)} />
                </div>
                <div className="space-y-1.5 w-52 shrink-0">
                  <label className="text-xs font-medium text-muted-foreground">Target Index</label>
                  <Input value={editIndex} onChange={e => setEditIndex(e.target.value)} placeholder="index-name" className="font-mono" />
                </div>
                <label className="flex items-center gap-2 text-sm pb-0.5 cursor-pointer shrink-0">
                  <input type="checkbox" checked={editActive} onChange={e => setEditActive(e.target.checked)} className="rounded" />
                  <span>Active</span>
                  {editActive && <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">Live on index</span>}
                </label>
                <Button size="sm" onClick={savePipeline} disabled={saving} className="shrink-0">
                  {saving ? "Saving…" : "Save Pipeline"}
                </Button>
              </div>
            </div>

            {/* Flow diagram */}
            {editStages.length > 0 && (
              <div className="bg-white rounded-xl border p-4 shadow-sm">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Pipeline Flow</p>
                <div className="flex items-center gap-1 flex-wrap">
                  <div className="px-2.5 py-1 rounded-full bg-gray-100 text-xs font-medium text-gray-600 shrink-0">Query In</div>
                  {editStages.map((s) => {
                    const meta = STAGE_TYPES.find(t => t.type === s.type) ?? STAGE_TYPES[6];
                    return (
                      <div key={s.id} className="flex items-center gap-1 shrink-0">
                        <ArrowRight className="w-3 h-3 text-muted-foreground" />
                        <span className={cn("flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border",
                          s.enabled ? meta.color : "bg-gray-50 text-gray-400 border-gray-200")}>
                          {meta.icon} {meta.label}
                          {!s.enabled && <span className="ml-1 text-gray-400">(off)</span>}
                        </span>
                      </div>
                    );
                  })}
                  <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                  <div className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 shrink-0">
                    ✅ Results
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  {enabledStages.length} of {editStages.length} stages active
                  {editActive ? " · Pipeline is live" : " · Pipeline is inactive (save with Active checked to enable)"}
                </p>
              </div>
            )}

            {/* Stages */}
            <div className="space-y-2">
              {editStages.length === 0 && (
                <div className="bg-white rounded-xl border p-8 text-center text-muted-foreground shadow-sm">
                  <Workflow className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm font-medium mb-1">No stages yet</p>
                  <p className="text-xs">Add stages below, or click <strong>Load Healthcare Example</strong> in the sidebar for a ready-made 6-stage pipeline.</p>
                </div>
              )}
              {editStages.map((s, i) => (
                <StageCard key={s.id} stage={s} index={i}
                  onRemove={() => setEditStages(prev => prev.filter((_, j) => j !== i))}
                  onChange={updated => setEditStages(prev => prev.map((x, j) => j === i ? updated : x))} />
              ))}
            </div>

            {addingStage ? (
              <div className="bg-white rounded-xl border p-4 shadow-sm">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Choose Stage Type</p>
                <div className="grid grid-cols-2 gap-2">
                  {STAGE_TYPES.map(t => (
                    <button key={t.type} onClick={() => addStage(t.type)}
                      className="text-left p-3 rounded-xl border hover:bg-accent transition-colors">
                      <div className="flex items-center gap-2 mb-1">
                        <span>{t.icon}</span>
                        <span className={cn("text-xs px-1.5 py-0.5 rounded-full border font-medium", t.color)}>{t.label}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{t.description}</p>
                    </button>
                  ))}
                </div>
                <Button size="sm" variant="outline" className="mt-3" onClick={() => setAddingStage(false)}>Cancel</Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setAddingStage(true)} className="w-full border-dashed">
                <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Stage
              </Button>
            )}
          </div>

          {/* Query Trace panel */}
          <div className="w-80 border-l bg-muted/10 flex flex-col overflow-hidden shrink-0">
            <div className="p-4 border-b bg-white space-y-2">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Query Trace</p>
              <p className="text-xs text-muted-foreground">See how each stage transforms your query before it reaches Elasticsearch.</p>
              <div className="flex gap-2">
                <Input value={traceQuery} onChange={e => setTraceQuery(e.target.value)}
                  placeholder="Type a test query…" className="flex-1 text-xs h-8" />
                <Button size="sm" className="h-8 shrink-0 px-3">
                  <Play className="w-3 h-3 mr-1" /> Trace
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {enabledStages.length === 0 ? (
                <div className="text-center pt-8 text-muted-foreground">
                  <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-20" />
                  <p className="text-xs">Add pipeline stages to see how they transform your query step by step.</p>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border bg-white p-3">
                    <p className="text-xs text-muted-foreground mb-1 font-medium">① Input Query</p>
                    <p className="text-sm font-mono">&ldquo;{traceQuery}&rdquo;</p>
                  </div>

                  {traceSteps.map((step, i) => {
                    const meta = STAGE_TYPES.find(t => t.type === step.stage.type) ?? STAGE_TYPES[6];
                    const changed = step.output !== step.prev;
                    const affectsQuery = ["query_rewrite"].includes(step.stage.type);
                    return (
                      <div key={step.stage.id} className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 h-px bg-border" />
                          <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", meta.color)}>
                            {i + 1}. {meta.icon} {meta.label}
                          </span>
                          <div className="flex-1 h-px bg-border" />
                        </div>
                        <div className="rounded-lg border bg-white p-3 space-y-1.5">
                          <p className="text-xs text-muted-foreground">{step.note}</p>
                          {affectsQuery && changed ? (
                            <div className="space-y-0.5">
                              <p className="text-xs text-red-400 font-mono line-through opacity-70">&ldquo;{step.prev}&rdquo;</p>
                              <p className="text-xs text-green-600 font-mono font-medium">&ldquo;{step.output}&rdquo;</p>
                            </div>
                          ) : (
                            <p className="text-xs font-mono text-muted-foreground/70 italic">
                              {affectsQuery ? "No change to query text" : "Operates on result set, not query text"}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-3">
                    <p className="text-xs text-primary font-semibold mb-1">✅ Final Query sent to Elasticsearch</p>
                    <p className="text-sm font-mono">&ldquo;{traceSteps.at(-1)?.output ?? traceQuery}&rdquo;</p>
                    <p className="text-xs text-muted-foreground mt-2">
                      + {traceSteps.filter(s => ["filter_inject", "boost_function", "rerank", "result_filter"].includes(s.stage.type)).length} result-level stage(s) applied after retrieval
                    </p>
                  </div>

                  {editIndex && (
                    <a href={`/providers?index=${encodeURIComponent(editIndex)}`} target="_blank" rel="noopener noreferrer">
                      <Button size="sm" className="w-full mt-1">
                        <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open Search with this Pipeline
                      </Button>
                    </a>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
