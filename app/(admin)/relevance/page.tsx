"use client";

import { useState, useEffect, useCallback } from "react";
import { Plus, Trash2, Save, Zap, Pin, TrendingDown, TrendingUp, ToggleLeft, ToggleRight, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IndexPicker } from "@/components/search/IndexPicker";
import { cn } from "@/lib/utils";
import type { IndexSchema, FieldDefinition, BusinessRule, RuleAction } from "@/types";

const ACTION_META: Record<RuleAction, { label: string; icon: React.ElementType; color: string; description: string }> = {
  pin:    { label: "Pin",    icon: Pin,          color: "text-blue-600 bg-blue-50",      description: "Always show at top" },
  boost:  { label: "Boost",  icon: TrendingUp,   color: "text-green-600 bg-green-50",   description: "Rank higher" },
  demote: { label: "Demote", icon: TrendingDown,  color: "text-orange-600 bg-orange-50", description: "Rank lower" },
  bury:   { label: "Bury",   icon: TrendingDown,  color: "text-red-600 bg-red-50",       description: "Push to bottom" },
  filter: { label: "Filter", icon: Zap,           color: "text-purple-600 bg-purple-50", description: "Exclude from results" },
};

const TYPE_CHIP: Record<string, string> = {
  text:          "bg-blue-50 text-blue-700",
  keyword:       "bg-purple-50 text-purple-700",
  semantic_text: "bg-indigo-50 text-indigo-700",
  integer:       "bg-green-50 text-green-700",
  float:         "bg-green-50 text-green-700",
  date:          "bg-orange-50 text-orange-700",
  boolean:       "bg-yellow-50 text-yellow-700",
  geo_point:     "bg-red-50 text-red-700",
  dense_vector:  "bg-pink-50 text-pink-700",
};

function BoostSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const pct = ((value - 0.1) / 9.9) * 100;
  return (
    <div className="flex items-center gap-2 flex-1">
      <div className="flex-1 relative h-1.5 bg-muted rounded-full">
        <div className="absolute left-0 top-0 h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
        <input
          type="range" min={0.1} max={10} step={0.5} value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="absolute inset-0 w-full opacity-0 cursor-pointer h-full"
        />
      </div>
      <span className={cn(
        "text-xs font-mono w-8 text-right font-semibold shrink-0",
        value > 3 ? "text-primary" : value < 1 ? "text-muted-foreground" : "text-foreground"
      )}>
        {value.toFixed(1)}
      </span>
    </div>
  );
}

export default function RelevancePage() {
  const [selectedIndex, setSelectedIndex] = useState<string>("");
  const [schema, setSchema] = useState<IndexSchema | null>(null);
  // fieldConfig tracks per-field overrides: searchable, filterable, boost
  const [fieldConfig, setFieldConfig] = useState<Record<string, { searchable: boolean; filterable: boolean; boost: number }>>({});
  const [rules, setRules] = useState<BusinessRule[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [newRule, setNewRule] = useState<Partial<BusinessRule>>({ trigger: "query_match", action: "boost", priority: 10, enabled: true });
  const [addingRule, setAddingRule] = useState(false);
  const [fieldSearch, setFieldSearch] = useState("");

  const loadRules = useCallback(async (schemaId: string) => {
    try {
      const res = await fetch(`/api/rules?schemaId=${schemaId}`);
      if (res.ok) setRules(await res.json());
    } catch { /* empty */ }
  }, []);

  const handleIndexChange = useCallback(async (indexName: string) => {
    setSelectedIndex(indexName);
    setSchema(null);
    setFieldConfig({});
    setRules([]);
    setFieldSearch("");
    setLoading(true);
    try {
      // Try saved schema first
      let loaded: IndexSchema | null = null;
      const savedRes = await fetch("/api/schema");
      if (savedRes.ok) {
        const all: IndexSchema[] = await savedRes.json();
        loaded = all.find((s) => s.indexName === indexName || s.id === indexName) ?? null;
      }
      // Fall back to live ES mappings
      if (!loaded || loaded.fields.length === 0) {
        const mapRes = await fetch(`/api/schema/mappings?index=${encodeURIComponent(indexName)}`);
        if (mapRes.ok) loaded = await mapRes.json();
      }
      if (loaded) {
        setSchema(loaded);
        // Init fieldConfig from schema
        const cfg: Record<string, { searchable: boolean; filterable: boolean; boost: number }> = {};
        for (const f of loaded.fields) {
          cfg[f.name] = { searchable: f.searchable, filterable: f.filterable, boost: f.boost ?? 1 };
        }
        setFieldConfig(cfg);
        loadRules(loaded.id);
      }
    } finally {
      setLoading(false);
    }
  }, [loadRules]);

  async function saveBoosts() {
    if (!schema) return;
    setSaving(true);
    try {
      const updated: IndexSchema = {
        ...schema,
        fields: schema.fields.map((f) => ({
          ...f,
          searchable: fieldConfig[f.name]?.searchable ?? f.searchable,
          filterable: fieldConfig[f.name]?.filterable ?? f.filterable,
          boost: fieldConfig[f.name]?.boost ?? f.boost,
        })),
      };
      const res = await fetch("/api/schema", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        setSchema(updated);
        setStatus({ type: "success", msg: "Field configuration saved." });
      } else {
        setStatus({ type: "error", msg: "Failed to save." });
      }
    } finally {
      setSaving(false);
      setTimeout(() => setStatus(null), 3000);
    }
  }

  function updateField(name: string, patch: Partial<{ searchable: boolean; filterable: boolean; boost: number }>) {
    setFieldConfig((prev) => ({ ...prev, [name]: { ...prev[name], ...patch } }));
  }

  async function saveRule() {
    if (!schema || !newRule.name || !newRule.actionValue) return;
    const rule: BusinessRule = {
      id: `rule-${Date.now()}`,
      name: newRule.name!,
      schemaId: schema.id,
      enabled: true,
      trigger: newRule.trigger as BusinessRule["trigger"],
      triggerValue: newRule.triggerValue,
      action: newRule.action as RuleAction,
      actionValue: newRule.actionValue,
      priority: newRule.priority ?? 10,
      createdAt: new Date().toISOString(),
    };
    const res = await fetch("/api/rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    });
    if (res.ok) {
      setRules((prev) => [...prev, rule]);
      setNewRule({ trigger: "query_match", action: "boost", priority: 10, enabled: true });
      setAddingRule(false);
      setStatus({ type: "success", msg: "Rule saved." });
      setTimeout(() => setStatus(null), 3000);
    }
  }

  async function toggleRule(rule: BusinessRule) {
    const updated = { ...rule, enabled: !rule.enabled };
    await fetch("/api/rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(updated) });
    setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
  }

  async function deleteRule(id: string) {
    await fetch("/api/rules", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    setRules((prev) => prev.filter((r) => r.id !== id));
  }

  const allFields = schema?.fields ?? [];
  const filteredFields = fieldSearch
    ? allFields.filter((f) => f.name.toLowerCase().includes(fieldSearch.toLowerCase()) || f.label.toLowerCase().includes(fieldSearch.toLowerCase()))
    : allFields;

  // Searchable text fields = boost sliders shown
  const boostableTypes = new Set(["text", "semantic_text", "keyword"]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Relevance Tuning"
        description="Configure field boosts and business rules to shape search ranking"
        breadcrumbs={[{ label: "Administration" }, { label: "Relevance Tuning" }]}
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <span className={cn(
                "text-xs px-3 py-1 rounded-full font-medium",
                status.type === "success" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
              )}>
                {status.msg}
              </span>
            )}
            <IndexPicker value={selectedIndex} onChange={handleIndexChange} placeholder="Select index to tune…" />
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-5xl">

        {!schema && !loading && (
          <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
            <Zap className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="font-medium">Select an index to tune</p>
            <p className="text-sm mt-1">All fields are loaded from live ES mappings automatically.</p>
          </div>
        )}

        {loading && (
          <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
            <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Loading fields from {selectedIndex}…</p>
          </div>
        )}

        {schema && !loading && (
          <>
            {/* Field Configuration */}
            <div className="bg-white rounded-lg border overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/20">
                <div>
                  <h3 className="text-sm font-semibold">Field Configuration &amp; Boosts</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {allFields.length} fields loaded from <span className="font-mono">{selectedIndex}</span>. Toggle searchable/filterable and set boost weights.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input
                      value={fieldSearch}
                      onChange={(e) => setFieldSearch(e.target.value)}
                      placeholder="Filter fields…"
                      className="pl-8 h-8 w-44 text-xs"
                    />
                  </div>
                  <Button size="sm" onClick={saveBoosts} disabled={saving}>
                    <Save className="w-3.5 h-3.5 mr-1.5" />
                    {saving ? "Saving…" : "Save"}
                  </Button>
                </div>
              </div>

              {filteredFields.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {fieldSearch ? `No fields match "${fieldSearch}"` : "No fields found in this index."}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/10 text-xs text-muted-foreground">
                        <th className="text-left px-4 py-2.5 font-medium">Field</th>
                        <th className="text-left px-4 py-2.5 font-medium">Type</th>
                        <th className="text-center px-4 py-2.5 font-medium">Searchable</th>
                        <th className="text-center px-4 py-2.5 font-medium">Filterable</th>
                        <th className="text-left px-4 py-2.5 font-medium w-64">Boost Weight</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFields.map((field: FieldDefinition) => {
                        const cfg = fieldConfig[field.name] ?? { searchable: field.searchable, filterable: field.filterable, boost: field.boost ?? 1 };
                        const canBoost = boostableTypes.has(field.type) && cfg.searchable;
                        return (
                          <tr key={field.name} className="border-b last:border-0 hover:bg-muted/5">
                            <td className="px-4 py-2.5">
                              <div className="font-mono text-xs font-medium">{field.name}</div>
                              {field.analyzer && field.type === "text" && (
                                <div className="text-xs text-muted-foreground">analyzer: {field.analyzer}</div>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", TYPE_CHIP[field.type] ?? "bg-gray-50 text-gray-600")}>
                                {field.type}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={cfg.searchable}
                                onChange={(e) => updateField(field.name, { searchable: e.target.checked })}
                                className="rounded cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={cfg.filterable}
                                onChange={(e) => updateField(field.name, { filterable: e.target.checked })}
                                className="rounded cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              {canBoost ? (
                                <BoostSlider
                                  value={cfg.boost}
                                  onChange={(v) => updateField(field.name, { boost: v })}
                                />
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  {!cfg.searchable ? "enable search to boost" : "not boostable"}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Legend */}
              <div className="px-5 py-3 border-t bg-muted/10 flex gap-6 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-muted-foreground/30" /> 0.1 = minimal weight</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-primary/40" /> 1.0 = default</span>
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-primary" /> 10.0 = maximum weight</span>
                <span className="ml-auto">Boost applies to text, keyword, and semantic_text fields when searchable is on.</span>
              </div>
            </div>

            {/* Business Rules */}
            <div className="bg-white rounded-lg border overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/20">
                <div>
                  <h3 className="text-sm font-semibold">Business Rules</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Pin, boost, demote, or bury specific documents based on queries.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => setAddingRule(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add Rule
                </Button>
              </div>

              {addingRule && (
                <div className="border-b p-5 bg-blue-50/40 space-y-4">
                  <h4 className="text-sm font-medium">New Rule</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Rule Name</label>
                      <Input
                        placeholder="e.g. Pin top result"
                        value={newRule.name ?? ""}
                        onChange={(e) => setNewRule((p) => ({ ...p, name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Priority</label>
                      <Input
                        type="number" min={1} max={100}
                        value={newRule.priority ?? 10}
                        onChange={(e) => setNewRule((p) => ({ ...p, priority: parseInt(e.target.value) }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Trigger</label>
                      <Select
                        value={newRule.trigger}
                        onValueChange={(v) => setNewRule((p) => ({ ...p, trigger: v as BusinessRule["trigger"] }))}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="query_match">Query matches keyword</SelectItem>
                          <SelectItem value="always">Always (all queries)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {newRule.trigger === "query_match" && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium text-muted-foreground">Trigger Keyword</label>
                        <Input
                          placeholder="e.g. cardiologist"
                          value={newRule.triggerValue ?? ""}
                          onChange={(e) => setNewRule((p) => ({ ...p, triggerValue: e.target.value }))}
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">Action</label>
                      <Select
                        value={newRule.action}
                        onValueChange={(v) => setNewRule((p) => ({ ...p, action: v as RuleAction }))}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(ACTION_META) as RuleAction[]).map((a) => (
                            <SelectItem key={a} value={a}>{ACTION_META[a].label} — {ACTION_META[a].description}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">
                        {newRule.action === "pin" ? "Document ID to pin" :
                         newRule.action === "boost" || newRule.action === "demote" ? "Boost multiplier (e.g. 1.5)" : "Value"}
                      </label>
                      <Input
                        placeholder={newRule.action === "pin" ? "doc-id-123" : "1.5"}
                        value={String(newRule.actionValue ?? "")}
                        onChange={(e) => setNewRule((p) => ({ ...p, actionValue: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={saveRule} disabled={!newRule.name || !newRule.actionValue}>Save Rule</Button>
                    <Button size="sm" variant="outline" onClick={() => setAddingRule(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              {rules.length === 0 && !addingRule ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  No rules defined.{" "}
                  <button className="text-primary hover:underline" onClick={() => setAddingRule(true)}>Add your first rule</button>
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/10 text-xs text-muted-foreground">
                      <th className="text-left px-4 py-2 font-medium">Rule</th>
                      <th className="text-left px-4 py-2 font-medium">Trigger</th>
                      <th className="text-left px-4 py-2 font-medium">Action</th>
                      <th className="text-left px-4 py-2 font-medium">Value</th>
                      <th className="text-center px-4 py-2 font-medium">Priority</th>
                      <th className="text-center px-4 py-2 font-medium">Active</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((rule) => {
                      const meta = ACTION_META[rule.action];
                      const Icon = meta.icon;
                      return (
                        <tr key={rule.id} className={cn("border-b last:border-0", !rule.enabled && "opacity-50")}>
                          <td className="px-4 py-2.5 font-medium">{rule.name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {rule.trigger === "always"
                              ? <span className="text-xs bg-muted px-2 py-0.5 rounded-full">Always</span>
                              : <span>query = <code className="text-xs bg-muted px-1 rounded">{rule.triggerValue}</code></span>}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium", meta.color)}>
                              <Icon className="w-3 h-3" />{meta.label}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{rule.actionValue}</td>
                          <td className="px-4 py-2.5 text-center text-muted-foreground text-xs">{rule.priority}</td>
                          <td className="px-4 py-2.5 text-center">
                            <button onClick={() => toggleRule(rule)}>
                              {rule.enabled
                                ? <ToggleRight className="w-5 h-5 text-primary" />
                                : <ToggleLeft className="w-5 h-5 text-muted-foreground" />}
                            </button>
                          </td>
                          <td className="px-4 py-2.5">
                            <button onClick={() => deleteRule(rule.id)} className="p-1 hover:bg-destructive/10 rounded">
                              <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
