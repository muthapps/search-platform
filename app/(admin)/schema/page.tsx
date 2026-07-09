"use client";

import { useState, useEffect, useCallback } from "react";
import { Plus, Edit2, Trash2, Database, Save, Play, Download, ChevronDown, ChevronUp, Info, Copy, Check } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndexPicker } from "@/components/search/IndexPicker";
import { cn } from "@/lib/utils";
import type { IndexSchema, FieldDefinition, FieldType } from "@/types";

const FIELD_TYPES: { value: FieldType; label: string; description: string }[] = [
  { value: "text",          label: "Text",          description: "Full-text searchable, analyzed" },
  { value: "keyword",       label: "Keyword",        description: "Exact match, filterable, facetable" },
  { value: "semantic_text", label: "Semantic Text",  description: "AI-powered semantic search" },
  { value: "date",          label: "Date",           description: "Date/time values" },
  { value: "integer",       label: "Integer",        description: "Whole numbers" },
  { value: "float",         label: "Float",          description: "Decimal numbers" },
  { value: "boolean",       label: "Boolean",        description: "True/false values" },
  { value: "geo_point",     label: "Geo Point",      description: "Latitude/longitude coordinates" },
  { value: "dense_vector",  label: "Dense Vector",   description: "ML embeddings" },
  { value: "nested",        label: "Nested",         description: "Array of objects" },
];

const TYPE_COLORS: Record<FieldType, string> = {
  text:          "bg-blue-50 text-blue-700 border-blue-200",
  keyword:       "bg-purple-50 text-purple-700 border-purple-200",
  semantic_text: "bg-indigo-50 text-indigo-700 border-indigo-200",
  date:          "bg-orange-50 text-orange-700 border-orange-200",
  integer:       "bg-green-50 text-green-700 border-green-200",
  float:         "bg-green-50 text-green-700 border-green-200",
  boolean:       "bg-yellow-50 text-yellow-700 border-yellow-200",
  geo_point:     "bg-red-50 text-red-700 border-red-200",
  dense_vector:  "bg-pink-50 text-pink-700 border-pink-200",
  sparse_vector: "bg-pink-50 text-pink-700 border-pink-200",
  nested:        "bg-gray-50 text-gray-700 border-gray-200",
};

// Analyzer presets
const ANALYZER_PRESETS: { label: string; key: string; settings: Record<string, unknown> }[] = [
  {
    label: "English (stemming + stop words)",
    key: "english_preset",
    settings: {
      analysis: {
        filter: { english_stop: { type: "stop", stopwords: "_english_" }, english_stemmer: { type: "stemmer", language: "english" } },
        analyzer: { english_custom: { tokenizer: "standard", filter: ["lowercase", "english_stop", "english_stemmer"] } },
      },
    },
  },
  {
    label: "N-gram autocomplete",
    key: "ngram_preset",
    settings: {
      analysis: {
        tokenizer: { ngram_tokenizer: { type: "ngram", min_gram: 2, max_gram: 4, token_chars: ["letter", "digit"] } },
        analyzer: { ngram_analyzer: { type: "custom", tokenizer: "ngram_tokenizer", filter: ["lowercase"] } },
      },
    },
  },
  {
    label: "Whitespace (no stemming)",
    key: "whitespace_preset",
    settings: {
      analysis: {
        analyzer: { whitespace_lowercase: { tokenizer: "whitespace", filter: ["lowercase"] } },
      },
    },
  },
  {
    label: "Shingle (phrase suggestions)",
    key: "shingle_preset",
    settings: {
      analysis: {
        filter: { shingle_filter: { type: "shingle", min_shingle_size: 2, max_shingle_size: 3 } },
        analyzer: { shingle_analyzer: { tokenizer: "standard", filter: ["lowercase", "shingle_filter"] } },
      },
    },
  },
];

const emptyField = (): FieldDefinition => ({
  name: "", type: "text", label: "",
  searchable: true, filterable: false, sortable: false, displayInResults: true, boost: 1,
});

export default function SchemaPage() {
  const [schemas, setSchemas] = useState<IndexSchema[]>([]);
  const [selected, setSelected] = useState<IndexSchema | null>(null);
  const [editingField, setEditingField] = useState<FieldDefinition | null>(null);
  const [editingFieldIdx, setEditingFieldIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importIndex, setImportIndex] = useState("");
  const [importing, setImporting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsJson, setSettingsJson] = useState("{}");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadSchemas = useCallback(async () => {
    try {
      const res = await fetch("/api/schema");
      if (res.ok) {
        const data = await res.json();
        setSchemas(data);
        if (!selected && data.length > 0) setSelected(data[0]);
      }
    } catch { /* empty state */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadSchemas(); }, [loadSchemas]);

  // Sync settings JSON when selected changes
  useEffect(() => {
    if (selected) {
      setSettingsJson(selected.settings ? JSON.stringify(selected.settings, null, 2) : "{}");
    }
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function applySettingsJson() {
    if (!selected) return;
    try {
      const parsed = JSON.parse(settingsJson);
      setSelected({ ...selected, settings: parsed });
      setSettingsError(null);
    } catch {
      setSettingsError("Invalid JSON — fix the syntax and try again.");
    }
  }

  function applyPreset(preset: typeof ANALYZER_PRESETS[number]) {
    if (!selected) return;
    const current = selected.settings ?? {};
    const merged = {
      ...current,
      analysis: {
        ...(current.analysis as Record<string, unknown> ?? {}),
        ...(preset.settings.analysis as Record<string, unknown>),
      },
    };
    const json = JSON.stringify(merged, null, 2);
    setSettingsJson(json);
    setSelected({ ...selected, settings: merged });
    setSettingsError(null);
  }

  async function importFromIndex() {
    if (!importIndex) return;
    setImporting(true);
    try {
      const res = await fetch(`/api/schema/mappings?index=${encodeURIComponent(importIndex)}`);
      if (!res.ok) throw new Error((await res.json()).error);
      const schema: IndexSchema = await res.json();
      // Give it a user-facing name and reset id so it saves as new
      schema.id = `schema-${Date.now()}`;
      schema.name = importIndex;
      setSelected(schema);
      setImportOpen(false);
      setImportIndex("");
      setStatus({ type: "success", msg: `Imported ${schema.fields.length} fields from ${importIndex}` });
      setTimeout(() => setStatus(null), 4000);
    } catch (e) {
      setStatus({ type: "error", msg: e instanceof Error ? e.message : "Import failed" });
      setTimeout(() => setStatus(null), 4000);
    } finally {
      setImporting(false);
    }
  }

  async function saveSchema() {
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch("/api/schema", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selected),
      });
      if (res.ok) {
        setStatus({ type: "success", msg: "Schema saved." });
        await loadSchemas();
      } else {
        setStatus({ type: "error", msg: "Failed to save schema." });
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatus(null), 3000);
    }
  }

  async function applyToIndex() {
    if (!selected) return;
    setApplying(true);
    try {
      const res = await fetch("/api/schema/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schemaId: selected.id }),
      });
      if (res.ok) {
        setStatus({ type: "success", msg: `Mappings applied to ${selected.indexName}` });
      } else {
        const err = await res.json();
        setStatus({ type: "error", msg: err.error || "Failed to apply." });
      }
    } finally {
      setApplying(false);
      setTimeout(() => setStatus(null), 5000);
    }
  }

  function startAddField() { setEditingField(emptyField()); setEditingFieldIdx(null); }
  function startEditField(field: FieldDefinition, idx: number) { setEditingField({ ...field }); setEditingFieldIdx(idx); }

  function saveField() {
    if (!editingField || !selected) return;
    const fields = [...selected.fields];
    if (editingFieldIdx !== null) fields[editingFieldIdx] = editingField;
    else fields.push(editingField);
    setSelected({ ...selected, fields });
    setEditingField(null);
    setEditingFieldIdx(null);
  }

  function removeField(idx: number) {
    if (!selected) return;
    setSelected({ ...selected, fields: selected.fields.filter((_, i) => i !== idx) });
  }

  function createNewSchema() {
    const schema: IndexSchema = {
      id: `schema-${Date.now()}`,
      name: "New Schema",
      indexName: "my-index",
      domain: "general",
      fields: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setSelected(schema);
    setSettingsJson("{}");
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Schema Manager"
        description="Define index mappings, analyzers, and field configurations"
        breadcrumbs={[{ label: "Administration" }, { label: "Schema Manager" }]}
        actions={
          <>
            {status && (
              <span className={cn(
                "text-xs px-3 py-1 rounded-full font-medium",
                status.type === "success" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
              )}>
                {status.msg}
              </span>
            )}
            {selected && (
              <>
                <Button variant="outline" size="sm" onClick={applyToIndex} disabled={applying}>
                  <Play className="w-3.5 h-3.5 mr-1.5" />
                  {applying ? "Applying…" : "Apply to Index"}
                </Button>
                <Button size="sm" onClick={saveSchema} disabled={saving}>
                  <Save className="w-3.5 h-3.5 mr-1.5" />
                  {saving ? "Saving…" : "Save"}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="w-56 border-r overflow-y-auto p-3 space-y-1">
          <Button variant="outline" size="sm" className="w-full justify-start gap-2 mb-1" onClick={createNewSchema}>
            <Plus className="w-3.5 h-3.5" /> New Schema
          </Button>
          <Button
            variant="outline" size="sm"
            className="w-full justify-start gap-2 mb-2"
            onClick={() => setImportOpen(!importOpen)}
          >
            <Download className="w-3.5 h-3.5" /> Import from Index
          </Button>

          {importOpen && (
            <div className="mb-2 p-2 bg-blue-50 rounded-md border border-blue-200 space-y-2">
              <p className="text-xs text-blue-700 font-medium">Pick an index to import its mappings:</p>
              <IndexPicker
                value={importIndex}
                onChange={setImportIndex}
                placeholder="Select index…"
                className="w-full"
              />
              <Button
                size="sm"
                className="w-full"
                onClick={importFromIndex}
                disabled={!importIndex || importing}
              >
                {importing ? "Importing…" : "Import"}
              </Button>
            </div>
          )}

          {schemas.length === 0 && (
            <p className="text-xs text-muted-foreground px-2 py-4 text-center">
              No schemas yet.<br />Create one or import from an index.
            </p>
          )}
          {schemas.map((s) => (
            <button
              key={s.id}
              onClick={() => { setSelected(s); }}
              className={cn(
                "w-full text-left px-3 py-2 rounded-md text-sm transition-colors",
                selected?.id === s.id ? "bg-primary text-primary-foreground" : "hover:bg-accent"
              )}
            >
              <div className="font-medium truncate">{s.name}</div>
              <div className={cn("text-xs truncate mt-0.5", selected?.id === s.id ? "text-primary-foreground/70" : "text-muted-foreground")}>
                {s.indexName}
              </div>
            </button>
          ))}
        </aside>

        {/* Main editor */}
        <div className="flex-1 overflow-y-auto">
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-8">
              <Database className="w-12 h-12 text-muted-foreground/40 mb-4" />
              <p className="text-muted-foreground">Select a schema, create a new one, or import from an existing index</p>
            </div>
          ) : (
            <div className="p-6 space-y-5 max-w-4xl">

              {/* Schema metadata */}
              <div className="bg-white rounded-lg border p-5 space-y-4">
                <h3 className="text-sm font-semibold">Schema Details</h3>
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Display Name</label>
                    <Input value={selected.name} onChange={(e) => setSelected({ ...selected, name: e.target.value })} placeholder="My Index" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Index Name</label>
                    <Input value={selected.indexName} onChange={(e) => setSelected({ ...selected, indexName: e.target.value })} placeholder="my-index" className="font-mono" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">Domain</label>
                    <Select value={selected.domain} onValueChange={(v) => setSelected({ ...selected, domain: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {["healthcare", "retail", "financial", "insurance", "knowledge", "general"].map((d) => (
                          <SelectItem key={d} value={d}>{d.charAt(0).toUpperCase() + d.slice(1)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Fields */}
              <div className="bg-white rounded-lg border overflow-hidden">
                <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/20">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold">Fields</h3>
                    <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{selected.fields.length}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => {
                      const mapping = {
                        mappings: {
                          properties: Object.fromEntries(
                            selected.fields.map(f => [f.name, {
                              type: f.type,
                              ...(f.analyzer ? { analyzer: f.analyzer } : {}),
                              ...(f.type === "dense_vector" ? { dims: f.dims ?? 768 } : {}),
                            }])
                          )
                        },
                        ...(selected.settings && Object.keys(selected.settings).length ? { settings: selected.settings } : {}),
                      };
                      navigator.clipboard.writeText(JSON.stringify(mapping, null, 2));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}>
                      {copied ? <Check className="w-3.5 h-3.5 mr-1 text-green-600" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                      {copied ? "Copied!" : "Copy Mapping"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={startAddField}>
                      <Plus className="w-3.5 h-3.5 mr-1" /> Add Field
                    </Button>
                  </div>
                </div>

                {selected.fields.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground text-sm">
                    No fields defined.{" "}
                    <button className="text-primary hover:underline" onClick={startAddField}>Add your first field</button>
                    {" "}or{" "}
                    <button className="text-primary hover:underline" onClick={() => setImportOpen(true)}>import from an index</button>.
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/10 text-xs text-muted-foreground">
                        <th className="text-left px-4 py-2 font-medium">Field Name</th>
                        <th className="text-left px-4 py-2 font-medium">Type</th>
                        <th className="text-left px-4 py-2 font-medium">Analyzer</th>
                        <th className="text-center px-4 py-2 font-medium">Search</th>
                        <th className="text-center px-4 py-2 font-medium">Filter</th>
                        <th className="text-center px-4 py-2 font-medium">Sort</th>
                        <th className="text-center px-4 py-2 font-medium">Boost</th>
                        <th className="px-4 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {selected.fields.map((field, idx) => (
                        <tr key={idx} className="border-b last:border-0 hover:bg-muted/5">
                          <td className="px-4 py-2.5 font-mono text-xs">{field.name}</td>
                          <td className="px-4 py-2.5">
                            <span className={cn("text-xs border px-2 py-0.5 rounded-full font-medium", TYPE_COLORS[field.type])}>
                              {field.type}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-muted-foreground font-mono">
                            {field.analyzer || (field.type === "text" ? "standard" : "—")}
                          </td>
                          <td className="px-4 py-2.5 text-center">{field.searchable ? <span className="text-green-600">✓</span> : <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-4 py-2.5 text-center">{field.filterable ? <span className="text-green-600">✓</span> : <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-4 py-2.5 text-center">{field.sortable ? <span className="text-green-600">✓</span> : <span className="text-muted-foreground">—</span>}</td>
                          <td className="px-4 py-2.5 text-center text-muted-foreground">{field.boost ?? "—"}</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1">
                              <button onClick={() => {
                                const fieldDef = { [field.name]: { type: field.type, ...(field.analyzer ? { analyzer: field.analyzer } : {}), ...(field.type === "dense_vector" ? { dims: field.dims ?? 768 } : {}) } };
                                navigator.clipboard.writeText(JSON.stringify(fieldDef, null, 2));
                              }} className="p-1 hover:bg-accent rounded" title="Copy field mapping">
                                <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                              </button>
                              <button onClick={() => startEditField(field, idx)} className="p-1 hover:bg-accent rounded">
                                <Edit2 className="w-3.5 h-3.5 text-muted-foreground" />
                              </button>
                              <button onClick={() => removeField(idx)} className="p-1 hover:bg-destructive/10 rounded">
                                <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Index Settings — analyzers / tokenizers */}
              <div className="bg-white rounded-lg border overflow-hidden">
                <button
                  className="w-full flex items-center justify-between px-5 py-3 hover:bg-muted/10 transition-colors"
                  onClick={() => setSettingsOpen(!settingsOpen)}
                >
                  <div>
                    <h3 className="text-sm font-semibold text-left">Index Settings — Analyzers &amp; Tokenizers</h3>
                    <p className="text-xs text-muted-foreground mt-0.5 text-left">
                      Custom analyzers, tokenizers, and token filters. Applied when "Apply to Index" is clicked.
                    </p>
                  </div>
                  {settingsOpen
                    ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
                    : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
                </button>

                {settingsOpen && (
                  <div className="border-t p-5 space-y-4">
                    {/* Presets */}
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-2">Quick Presets</p>
                      <div className="flex flex-wrap gap-2">
                        {ANALYZER_PRESETS.map((p) => (
                          <button
                            key={p.key}
                            onClick={() => applyPreset(p)}
                            className="text-xs px-3 py-1.5 rounded-full border hover:bg-accent transition-colors"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* JSON editor */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-medium text-muted-foreground">Settings JSON</p>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Info className="w-3 h-3" />
                          <span>Passed directly as Elasticsearch <code className="bg-muted px-1 rounded">index.settings</code></span>
                        </div>
                      </div>
                      <textarea
                        value={settingsJson}
                        onChange={(e) => { setSettingsJson(e.target.value); setSettingsError(null); }}
                        className="w-full font-mono text-xs border rounded-md p-3 h-56 resize-y bg-gray-50 focus:outline-none focus:ring-1 focus:ring-primary"
                        spellCheck={false}
                      />
                      {settingsError && (
                        <p className="text-xs text-destructive">{settingsError}</p>
                      )}
                      <Button size="sm" variant="outline" onClick={applySettingsJson}>
                        Apply Settings JSON
                      </Button>
                    </div>

                    {/* Per-field analyzer helper */}
                    <div className="bg-muted/30 rounded-md p-3 text-xs text-muted-foreground space-y-1">
                      <p className="font-medium text-foreground">Applying custom analyzers to fields</p>
                      <p>After adding an analyzer in the JSON above, edit any <span className="font-mono">text</span> field and set its Analyzer name to match. Example: set analyzer to <span className="font-mono">english_custom</span> after adding the English preset.</p>
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}
        </div>

        {/* Field editor drawer */}
        {editingField && (
          <aside className="w-80 border-l bg-background overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">{editingFieldIdx !== null ? "Edit Field" : "Add Field"}</h3>
              <button onClick={() => setEditingField(null)} className="text-muted-foreground hover:text-foreground text-lg leading-none">×</button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Field Name</label>
                <Input
                  value={editingField.name}
                  onChange={(e) => setEditingField({ ...editingField, name: e.target.value })}
                  placeholder="e.g. title"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Display Label</label>
                <Input
                  value={editingField.label}
                  onChange={(e) => setEditingField({ ...editingField, label: e.target.value })}
                  placeholder="e.g. Title"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Field Type</label>
                <Select
                  value={editingField.type}
                  onValueChange={(v) => setEditingField({ ...editingField, type: v as FieldType })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FIELD_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        <div>
                          <div className="font-medium">{t.label}</div>
                          <div className="text-xs text-muted-foreground">{t.description}</div>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {editingField.type === "text" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Analyzer</label>
                  <Input
                    value={editingField.analyzer ?? "standard"}
                    onChange={(e) => setEditingField({ ...editingField, analyzer: e.target.value })}
                    placeholder="standard"
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground">Built-in: standard, english, whitespace, keyword, simple. Or use a custom analyzer name defined in Index Settings.</p>
                </div>
              )}

              {editingField.type === "semantic_text" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Inference ID</label>
                  <Input
                    value={editingField.inferenceId ?? ""}
                    onChange={(e) => setEditingField({ ...editingField, inferenceId: e.target.value })}
                    placeholder=".elser-2-elasticsearch"
                    className="font-mono"
                  />
                </div>
              )}

              {editingField.type === "dense_vector" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Dimensions</label>
                  <Input
                    type="number" min={1}
                    value={editingField.dims ?? 768}
                    onChange={(e) => setEditingField({ ...editingField, dims: parseInt(e.target.value) })}
                  />
                </div>
              )}

              <div className="pt-2 space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Capabilities</label>
                {([
                  { key: "searchable",      label: "Searchable" },
                  { key: "filterable",      label: "Filterable / Facetable" },
                  { key: "sortable",        label: "Sortable" },
                  { key: "displayInResults", label: "Display in Results" },
                ] as const).map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingField[key] as boolean}
                      onChange={(e) => setEditingField({ ...editingField, [key]: e.target.checked })}
                      className="rounded"
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>

              {editingField.searchable && editingField.type === "text" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Boost (1 = default)</label>
                  <Input
                    type="number" min="0.1" max="10" step="0.5"
                    value={editingField.boost ?? 1}
                    onChange={(e) => setEditingField({ ...editingField, boost: parseFloat(e.target.value) })}
                  />
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <Button size="sm" onClick={saveField} className="flex-1">
                {editingFieldIdx !== null ? "Update Field" : "Add Field"}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditingField(null)}>Cancel</Button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
