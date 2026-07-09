"use client";

import { useState, useEffect, useCallback } from "react";
import { Layout, Plus, Trash2, Eye, CheckCircle, AlertCircle, RefreshCw, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ExperienceConfig } from "@/types";

interface FieldDef { name: string; type: string }

const LAYOUT_OPTIONS = [
  { value: "list",  label: "List",   icon: "☰", description: "Full-width rows" },
  { value: "grid",  label: "Grid",   icon: "⊞", description: "2–3 column cards" },
  { value: "table", label: "Table",  icon: "⊟", description: "Tabular with columns" },
];

export default function ExperiencePage() {
  const [experiences, setExperiences] = useState<ExperienceConfig[]>([]);
  const [selected, setSelected] = useState<ExperienceConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Available indices and fields
  const [indices, setIndices] = useState<string[]>([]);
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);

  // Form state
  const [name, setName] = useState("New Experience");
  const [indexName, setIndexName] = useState("");
  const [layout, setLayout] = useState<"grid" | "list" | "table">("list");
  const [pageSize, setPageSize] = useState(10);
  const [showFilters, setShowFilters] = useState(true);
  const [showSort, setShowSort] = useState(true);
  const [titleField, setTitleField] = useState("");
  const [subtitleField, setSubtitleField] = useState("");
  const [badgeField, setBadgeField] = useState("");
  const [imageField, setImageField] = useState("");
  const [extraFields, setExtraFields] = useState<{ key: string; label: string }[]>([]);

  const showStatus = (ok: boolean, msg: string) => {
    setStatus({ ok, msg }); setTimeout(() => setStatus(null), 4000);
  };

  // Load saved experiences and available indices
  useEffect(() => {
    fetch("/api/experience").then(r => r.ok ? r.json() : []).then(setExperiences).catch(() => {});
    fetch("/api/indices").then(r => r.ok ? r.json() : []).then((list: {name:string}[] | string[]) => {
      const names = list.map(i => typeof i === "string" ? i : i.name).filter(n => !n.startsWith("."));
      setIndices(names.length ? names : ["healthcare-providers", "products", "articles"]);
    }).catch(() => setIndices(["healthcare-providers", "products", "articles"]));
  }, []);

  // Load fields when index changes
  useEffect(() => {
    if (!indexName) { setFields([]); return; }
    setFieldsLoading(true);
    fetch(`/api/schema/mappings?index=${encodeURIComponent(indexName)}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.fields) setFields(data.fields.map((f: { name: string; type: string }) => ({ name: f.name, type: f.type })));
      })
      .catch(() => {})
      .finally(() => setFieldsLoading(false));
  }, [indexName]);

  function applyExperience(e: ExperienceConfig) {
    setSelected(e);
    setName(e.name);
    setIndexName(e.indexName);
    setLayout((e.layout as "grid" | "list" | "table") ?? "list");
    setPageSize(e.pageSize ?? 10);
    setShowFilters(e.showFilters ?? true);
    setShowSort(e.showSort ?? true);
    setTitleField(e.resultCard?.title?.replace(/\{\{|\}\}/g, "") ?? "");
    setSubtitleField(e.resultCard?.subtitle?.replace(/\{\{|\}\}/g, "") ?? "");
    setBadgeField(e.resultCard?.badge?.replace(/\{\{|\}\}/g, "") ?? "");
    setImageField(e.resultCard?.image?.replace(/\{\{|\}\}/g, "") ?? "");
    setExtraFields(e.resultCard?.fields?.map(f => ({ key: f.key, label: f.label })) ?? []);
    setPreview(false);
  }

  function newExperience() {
    setSelected(null);
    setName("New Experience"); setLayout("list"); setPageSize(10);
    setShowFilters(true); setShowSort(true);
    setTitleField(""); setSubtitleField(""); setBadgeField("");
    setImageField(""); setExtraFields([]);
    setPreview(false);
  }

  async function save() {
    setSaving(true);
    const config: ExperienceConfig = {
      id: selected?.id ?? crypto.randomUUID(),
      name, indexName, layout, pageSize, showFilters, showSort,
      resultCard: {
        title: titleField ? `{{${titleField}}}` : "",
        subtitle: subtitleField ? `{{${subtitleField}}}` : undefined,
        badge: badgeField ? `{{${badgeField}}}` : undefined,
        image: imageField ? `{{${imageField}}}` : undefined,
        fields: extraFields,
        showScore: false,
      },
    };
    const res = await fetch("/api/experience", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config),
    });
    if (res.ok) {
      showStatus(true, "Experience saved.");
      setSelected(config);
      setExperiences(prev => {
        const idx = prev.findIndex(e => e.id === config.id);
        return idx >= 0 ? prev.map(e => e.id === config.id ? config : e) : [...prev, config];
      });
    } else showStatus(false, "Save failed.");
    setSaving(false);
  }

  async function deleteExp(id: string) {
    await fetch("/api/experience", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setExperiences(prev => prev.filter(e => e.id !== id));
    if (selected?.id === id) newExperience();
  }

  // Field picker component
  const textFields = fields.filter(f => ["text", "keyword"].includes(f.type));
  const allFields = fields;

  function FieldSelect({ value, onChange, placeholder, allowedTypes }: { value: string; onChange: (v: string) => void; placeholder: string; allowedTypes?: string[] }) {
    const opts = allowedTypes ? fields.filter(f => allowedTypes.includes(f.type)) : allFields;
    return (
      <div className="relative">
        <select value={value} onChange={e => onChange(e.target.value)}
          className="w-full border rounded-md px-2 py-1.5 text-sm bg-white appearance-none pr-7">
          <option value="">{placeholder}</option>
          {opts.map(f => <option key={f.name} value={f.name}>{f.name} ({f.type})</option>)}
        </select>
        <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground text-xs">▼</div>
      </div>
    );
  }

  // Mock preview using selected field names
  const mockDoc: Record<string, string> = {
    [titleField]:    "Dr. Sarah Johnson",
    [subtitleField]: "Cardiology · Internal Medicine",
    [badgeField]:    "Accepting",
    [imageField]:    "",
  };
  extraFields.forEach(f => { mockDoc[f.key] = "Sample value"; });

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Experience Builder"
        description="Design search result layouts and card templates for each index"
        breadcrumbs={[{ label: "Search" }, { label: "Experience Builder" }]}
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1.5",
                status.ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.ok ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
            <Button size="sm" variant="outline" onClick={newExperience}><Plus className="w-3.5 h-3.5 mr-1.5" /> New</Button>
          </div>
        }
      />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <div className="w-52 border-r bg-muted/20 flex flex-col shrink-0 overflow-y-auto">
          <div className="p-3 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Saved Experiences</p>
          </div>
          {loading ? <div className="p-3 text-xs text-muted-foreground text-center">Loading…</div>
            : experiences.length === 0
              ? <div className="p-4 text-xs text-muted-foreground text-center">None yet.</div>
              : experiences.map(e => (
                <div key={e.id} onClick={() => applyExperience(e)}
                  className={cn("group flex items-center justify-between px-3 py-2.5 cursor-pointer hover:bg-accent border-b",
                    selected?.id === e.id && "bg-primary/5 border-l-2 border-l-primary")}>
                  <div className="overflow-hidden flex-1">
                    <p className="text-sm font-medium truncate">{e.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{e.indexName} · {e.layout ?? "list"}</p>
                  </div>
                  <button onClick={ev => { ev.stopPropagation(); deleteExp(e.id); }}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/10 rounded shrink-0">
                    <Trash2 className="w-3 h-3 text-muted-foreground hover:text-destructive" />
                  </button>
                </div>
              ))}
        </div>

        {/* Editor + preview */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-5">

            {/* 1. Index + layout */}
            <div className="bg-white rounded-lg border p-4 space-y-4">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">1</span>
                Choose Index &amp; Layout
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Experience Name</label>
                  <Input value={name} onChange={e => setName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Target Index</label>
                  <select value={indexName} onChange={e => setIndexName(e.target.value)}
                    className="w-full border rounded-md px-2 py-1.5 text-sm bg-white">
                    <option value="">Select index…</option>
                    {indices.map(i => <option key={i} value={i}>{i}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                {LAYOUT_OPTIONS.map(l => (
                  <button key={l.value} onClick={() => setLayout(l.value as "grid" | "list" | "table")}
                    className={cn("flex-1 rounded-lg border p-3 text-center transition-colors",
                      layout === l.value ? "bg-primary/5 border-primary" : "hover:bg-accent")}>
                    <div className="text-xl mb-1">{l.icon}</div>
                    <div className="text-xs font-medium">{l.label}</div>
                    <div className="text-xs text-muted-foreground">{l.description}</div>
                  </button>
                ))}
              </div>
              <div className="flex gap-6 text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="number" min={1} max={100} value={pageSize} onChange={e => setPageSize(Number(e.target.value))}
                    className="w-14 border rounded px-2 py-1 text-sm" />
                  results per page
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={showFilters} onChange={e => setShowFilters(e.target.checked)} />
                  Show Filters
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={showSort} onChange={e => setShowSort(e.target.checked)} />
                  Show Sort
                </label>
              </div>
            </div>

            {/* 2. Result card fields */}
            <div className="bg-white rounded-lg border p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">2</span>
                  Result Card Fields
                  {fieldsLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}
                </h3>
                {!indexName && <span className="text-xs text-muted-foreground">Select an index first to see available fields</span>}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Title <span className="text-red-500">*</span></label>
                  <p className="text-xs text-muted-foreground">Main heading for each result card</p>
                  <FieldSelect value={titleField} onChange={setTitleField} placeholder="Pick title field…" allowedTypes={["text", "keyword"]} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Subtitle</label>
                  <p className="text-xs text-muted-foreground">Secondary line under the title</p>
                  <FieldSelect value={subtitleField} onChange={setSubtitleField} placeholder="Pick subtitle field…" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Badge</label>
                  <p className="text-xs text-muted-foreground">Status chip (e.g. Accepting Patients)</p>
                  <FieldSelect value={badgeField} onChange={setBadgeField} placeholder="Pick badge field…" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Image / Avatar</label>
                  <p className="text-xs text-muted-foreground">URL field for thumbnail image</p>
                  <FieldSelect value={imageField} onChange={setImageField} placeholder="Pick image URL field…" allowedTypes={["keyword", "text"]} />
                </div>
              </div>

              {/* Extra fields */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold">Additional Info Fields</label>
                  <button onClick={() => setExtraFields(prev => [...prev, { key: "", label: "" }])}
                    className="text-xs text-primary hover:underline flex items-center gap-0.5">
                    <Plus className="w-3 h-3" /> Add field
                  </button>
                </div>
                <div className="space-y-2">
                  {extraFields.map((f, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <div className="flex-1">
                        <FieldSelect value={f.key} onChange={v => setExtraFields(prev => prev.map((x, j) => j === i ? { ...x, key: v } : x))}
                          placeholder="Field…" />
                      </div>
                      <Input value={f.label} onChange={e => setExtraFields(prev => prev.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                        placeholder="Display label" className="w-36 text-sm" />
                      <button onClick={() => setExtraFields(prev => prev.filter((_, j) => j !== i))}
                        className="p-1 hover:bg-destructive/10 rounded shrink-0">
                        <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2 items-center">
              <Button size="sm" onClick={save} disabled={saving || !indexName || !titleField}>
                {saving ? "Saving…" : "Save Experience"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPreview(!preview)}>
                <Eye className="w-3.5 h-3.5 mr-1.5" /> {preview ? "Hide" : "Preview"}
              </Button>
              {indexName && (
                <a
                  href={`/providers?index=${encodeURIComponent(indexName)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button size="sm" variant="outline" className="text-primary border-primary hover:bg-primary hover:text-white">
                    <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Launch Search
                  </Button>
                </a>
              )}
            </div>
          </div>

          {/* Preview panel */}
          {preview && (
            <div className="w-72 border-l bg-muted/10 overflow-y-auto p-4 space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Card Preview</p>
              <p className="text-xs text-muted-foreground">Mock data — real values come from your index.</p>

              <div className="bg-white rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  {imageField && (
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-sm shrink-0">
                      {mockDoc[titleField]?.[0] ?? "?"}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sm truncate">{mockDoc[titleField] || <span className="text-muted-foreground italic">Title field</span>}</p>
                      {badgeField && (
                        <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full shrink-0">
                          {mockDoc[badgeField] || badgeField}
                        </span>
                      )}
                    </div>
                    {subtitleField && <p className="text-xs text-muted-foreground mt-0.5">{mockDoc[subtitleField] || subtitleField}</p>}
                    {extraFields.map(f => f.key && (
                      <p key={f.key} className="text-xs mt-1">
                        <span className="text-muted-foreground">{f.label || f.key}: </span>
                        <span>Sample value</span>
                      </p>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-muted/30 rounded-md p-3 text-xs space-y-1">
                <p className="font-medium">Card config</p>
                {[["Title", titleField], ["Subtitle", subtitleField], ["Badge", badgeField], ["Image", imageField]].filter(([,v]) => v).map(([l, v]) => (
                  <p key={l}><span className="text-muted-foreground">{l}:</span> <code className="font-mono">{v}</code></p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
