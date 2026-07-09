"use client";

import { useState, useEffect, useCallback } from "react";
import {
  FlaskConical, Plus, Trash2, Play, Save, CheckCircle, AlertCircle,
  RefreshCw, ChevronDown, ChevronRight, Code2, FileText, Sparkles
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface FieldDef { name: string; type: string }
interface Hit { id: string; score: number; source: Record<string, unknown> }
interface Results { total: number; took: number; hits: Hit[]; aggs?: Record<string, unknown> }
interface SavedTemplate { id: string; name: string; indexName: string; mustache: string; params: Record<string, string> }
interface FilterRow { field: string; op: "is" | "is_not" | "gt" | "lt"; value: string }
interface AggRow { field: string; type: "terms" | "date_histogram"; label: string }

const OPS = [
  { value: "is",     label: "=" },
  { value: "is_not", label: "≠" },
  { value: "gt",     label: ">" },
  { value: "lt",     label: "<" },
] as const;

// Fetch top values for a keyword field to power filter dropdowns
async function fetchFieldValues(indexName: string, field: string): Promise<string[]> {
  try {
    const body = JSON.stringify({ query: { match_all: {} }, size: 0, aggs: { vals: { terms: { field, size: 20 } } } });
    const res = await fetch("/api/query-templates/execute", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ indexName, body }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const buckets = (data.aggs?.vals as { buckets?: { key: string }[] })?.buckets ?? [];
    return buckets.map((b) => String(b.key));
  } catch { return []; }
}

// Generate a Mustache-style ES search template from current config
function buildMustache(
  searchFields: { field: string; boost: number }[],
  filters: FilterRow[],
  aggs: AggRow[],
  sortField: string,
  sortOrder: string,
): string {
  const fields = searchFields.filter(f => f.field).map(f => f.boost !== 1 ? `"${f.field}^${f.boost}"` : `"${f.field}"`);

  const queryBlock = fields.length > 0
    ? `    "query": {
      "multi_match": {
        "query": "{{query}}",
        "fields": [${fields.join(", ")}],
        "type": "best_fields"
      }
    }`
    : `    "query": { "match_all": {} }`;

  const filterLines = filters.filter(f => f.field).map(f => {
    if (f.op === "is")     return `      { "term": { "${f.field}": "{{${f.field}}}" } }`;
    if (f.op === "is_not") return `      { "bool": { "must_not": [{ "term": { "${f.field}": "{{${f.field}}}" } }] } }`;
    if (f.op === "gt")     return `      { "range": { "${f.field}": { "gt": "{{${f.field}_min}}" } } }`;
    if (f.op === "lt")     return `      { "range": { "${f.field}": { "lt": "{{${f.field}_max}}" } } }`;
    return "";
  }).filter(Boolean);

  const aggLines = aggs.filter(a => a.field).map(a =>
    `    "${a.label || a.field}": { "${a.type}": { "field": "${a.field}"${a.type === "date_histogram" ? ', "calendar_interval": "month"' : ", \"size\": 10"} } }`
  );

  const sortLine = sortField
    ? `    { "${sortField}": { "order": "${sortOrder}" } }`
    : `    { "_score": { "order": "desc" } }`;

  return `{
${queryBlock},
    "size": {{size}},
    "from": {{from}}${filterLines.length ? `,
    "post_filter": {
      "bool": {
        "filter": [
${filterLines.join(",\n")}
        ]
      }
    }` : ""}${aggLines.length ? `,
    "aggs": {
${aggLines.join(",\n")}
    }` : ""}${sortField ? `,
    "sort": [
${sortLine}
    ]` : ""}
}`;
}

// Build runtime ES body from current state
function buildESBody(
  queryParam: string,
  searchFields: { field: string; boost: number }[],
  filters: FilterRow[],
  aggs: AggRow[],
  sortField: string,
  sortOrder: string,
  size: number,
): Record<string, unknown> {
  const fieldsWithBoost = searchFields.filter(f => f.field).map(f => f.boost !== 1 ? `${f.field}^${f.boost}` : f.field);

  let query: unknown = fieldsWithBoost.length > 0
    ? { multi_match: { query: queryParam || "*", fields: fieldsWithBoost, type: "best_fields" } }
    : { match_all: {} };

  const filterClauses: unknown[] = [];
  for (const f of filters.filter(f => f.field && f.value)) {
    if (f.op === "is")     filterClauses.push({ term: { [f.field]: f.value } });
    if (f.op === "is_not") filterClauses.push({ bool: { must_not: [{ term: { [f.field]: f.value } }] } });
    if (f.op === "gt")     filterClauses.push({ range: { [f.field]: { gt: f.value } } });
    if (f.op === "lt")     filterClauses.push({ range: { [f.field]: { lt: f.value } } });
  }

  if (filterClauses.length > 0) {
    query = { bool: { must: [query], filter: filterClauses } };
  }

  const body: Record<string, unknown> = { query, size };
  if (sortField) {
    body.sort = [{ [sortField]: { order: sortOrder } }];
    body.track_scores = true;
  }

  const aggObj: Record<string, unknown> = {};
  for (const a of aggs.filter(a => a.field)) {
    const key = a.label || a.field;
    aggObj[key] = a.type === "terms"
      ? { terms: { field: a.field, size: 10 } }
      : { date_histogram: { field: a.field, calendar_interval: "month" } };
  }
  if (Object.keys(aggObj).length > 0) body.aggs = aggObj;

  return body;
}

// Render a hit card with real content
function HitCard({ hit, index, maxScore }: { hit: Hit; index: number; maxScore: number }) {
  const [open, setOpen] = useState(false);
  const src = hit.source;
  const title = (src.title ?? src.name ?? src.heading ?? src.url ?? Object.values(src).find(v => typeof v === "string" && v.length > 3)) as string | undefined;
  const subtitle = Object.entries(src).find(([k, v]) => k !== "title" && k !== "name" && typeof v === "string" && (v as string).length > 20);
  const scorePercent = maxScore > 0 ? Math.round((hit.score / maxScore) * 100) : 0;

  return (
    <div className="bg-white border rounded-lg overflow-hidden">
      <div className="p-3">
        <div className="flex items-start gap-2">
          <span className="text-xs text-muted-foreground font-mono shrink-0 mt-0.5 w-5 text-right">{index + 1}</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">
              {title ? String(title).slice(0, 80) : `Result #${index + 1}`}
            </p>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                {String(subtitle[1]).slice(0, 120)}
              </p>
            )}
            <div className="flex items-center gap-2 mt-1.5">
              {/* Score bar */}
              <div className="flex items-center gap-1.5">
                <div className="w-16 h-1.5 bg-muted rounded-full overflow-hidden">
                  <div
                    className={cn("h-full rounded-full", scorePercent > 60 ? "bg-green-500" : scorePercent > 30 ? "bg-amber-500" : "bg-muted-foreground/40")}
                    style={{ width: `${Math.max(scorePercent, 4)}%` }}
                  />
                </div>
                <span className="text-xs font-mono text-muted-foreground">
                  {hit.score > 0 ? hit.score.toFixed(4) : "—"}
                </span>
              </div>
              <span className="text-xs text-muted-foreground opacity-50 font-mono truncate">{hit.id.slice(0, 16)}…</span>
            </div>
          </div>
          <button onClick={() => setOpen(!open)} className="p-1 hover:bg-muted rounded shrink-0">
            {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t bg-gray-950 p-3">
          <pre className="text-xs text-green-400 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(src, null, 2).slice(0, 1500)}</pre>
        </div>
      )}
    </div>
  );
}

export default function QueryLabPage() {
  const [indices, setIndices] = useState<string[]>([]);
  const [indexName, setIndexName] = useState("");
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [fieldsLoading, setFieldsLoading] = useState(false);

  const [searchFields, setSearchFields] = useState<{ field: string; boost: number }[]>([]);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [aggs, setAggs] = useState<AggRow[]>([]);
  const [size, setSize] = useState(10);
  const [queryParam, setQueryParam] = useState("");
  const [sortField, setSortField] = useState("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Filter value dropdowns
  const [filterValues, setFilterValues] = useState<Record<number, string[]>>({});

  // View state
  const [showAggs, setShowAggs] = useState(false);
  const [activeTab, setActiveTab] = useState<"builder" | "json" | "template">("builder");
  const [rawJson, setRawJson] = useState("");

  // Templates
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [templateName, setTemplateName] = useState("My Query");
  const [saving, setSaving] = useState(false);

  // Results
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);

  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const showStatus = (ok: boolean, msg: string) => { setStatus({ ok, msg }); setTimeout(() => setStatus(null), 4000); };

  useEffect(() => {
    fetch("/api/indices").then(r => r.ok ? r.json() : [])
      .then((list: { name: string }[] | string[]) => {
        const names = list.map(i => typeof i === "string" ? i : i.name).filter(n => !n.startsWith("."));
        setIndices(names.length ? names : []);
      }).catch(() => {});
    fetch("/api/query-templates").then(r => r.ok ? r.json() : []).then(setTemplates).catch(() => {});
  }, []);

  useEffect(() => {
    if (!indexName) { setFields([]); setSearchFields([]); return; }
    setFieldsLoading(true);
    setSearchFields([]); setFilters([]); setAggs([]); setFilterValues({});
    fetch(`/api/schema/mappings?index=${encodeURIComponent(indexName)}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.fields) {
          const f: FieldDef[] = data.fields.map((x: { name: string; type: string }) => ({ name: x.name, type: x.type }));
          setFields(f);
          const textFields = f.filter(x => x.type === "text").slice(0, 3);
          setSearchFields(textFields.map(x => ({ field: x.name, boost: 1 })));
          setTemplateName(`${indexName} search`);
        }
      }).catch(() => {}).finally(() => setFieldsLoading(false));
  }, [indexName]);

  // When a filter field changes, load its values
  const loadFilterValues = useCallback(async (rowIndex: number, field: string) => {
    if (!field || !indexName) return;
    const vals = await fetchFieldValues(indexName, field);
    setFilterValues(prev => ({ ...prev, [rowIndex]: vals }));
  }, [indexName]);

  const currentBody = buildESBody(queryParam, searchFields, filters, aggs, sortField, sortOrder, size);
  const mustache = buildMustache(searchFields, filters, aggs, sortField, sortOrder);

  // Keep raw JSON in sync
  useEffect(() => {
    if (activeTab === "json") setRawJson(JSON.stringify(currentBody, null, 2));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, searchFields, filters, aggs, sortField, sortOrder, size, queryParam]);

  async function runQuery() {
    if (!indexName) { showStatus(false, "Pick an index first."); return; }
    setRunning(true); setResults(null); setResultError(null);
    try {
      const body = activeTab === "json" ? rawJson : JSON.stringify(currentBody);
      const res = await fetch("/api/query-templates/execute", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ indexName, body }),
      });
      const data = await res.json();
      if (res.ok) setResults(data);
      else setResultError(data.error ?? "Execution failed.");
    } catch (e) { setResultError(String(e)); }
    finally { setRunning(false); }
  }

  async function saveTemplate() {
    if (!indexName || !templateName) return;
    setSaving(true);
    const params: Record<string, string> = { query: "search term", size: "10", from: "0" };
    filters.filter(f => f.field).forEach(f => { params[f.field] = "value"; });
    const t: SavedTemplate = { id: crypto.randomUUID(), name: templateName, indexName, mustache, params };
    const res = await fetch("/api/query-templates", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...t, body: currentBody }),
    });
    if (res.ok) { showStatus(true, "Template saved."); setTemplates(prev => [...prev, t]); }
    else showStatus(false, "Save failed.");
    setSaving(false);
  }

  const textFields = fields.filter(f => ["text", "keyword"].includes(f.type));
  const filterableFields = fields.filter(f => ["keyword", "boolean", "integer", "float", "long"].includes(f.type));
  const sortableFields = fields.filter(f => ["keyword", "date", "integer", "float", "long"].includes(f.type));
  const maxScore = results ? Math.max(...results.hits.map(h => h.score), 0.001) : 1;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Query Lab"
        description="Build and test search queries, then save them as reusable templates"
        breadcrumbs={[{ label: "Intelligence" }, { label: "Query Lab" }]}
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1.5",
                status.ok ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.ok ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
          </div>
        }
      />

      <div className="flex-1 flex min-h-0">
        {/* Saved templates sidebar */}
        {templates.length > 0 && (
          <div className="w-44 border-r bg-muted/20 flex flex-col shrink-0 overflow-y-auto">
            <div className="p-3 border-b">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Saved Templates</p>
            </div>
            {templates.map(t => (
              <button key={t.id} onClick={() => { setIndexName(t.indexName); setTemplateName(t.name); setActiveTab("json"); setRawJson(t.mustache); }}
                className="group text-left px-3 py-2.5 hover:bg-accent border-b">
                <p className="text-xs font-medium truncate">{t.name}</p>
                <p className="text-xs text-muted-foreground font-mono truncate">{t.indexName}</p>
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Builder column */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 min-w-0">

            {/* Index + search bar */}
            <div className="bg-white rounded-xl border shadow-sm p-4 space-y-3">
              <div className="flex gap-2 items-end">
                <div className="space-y-1 w-56">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Index</label>
                  <select value={indexName} onChange={e => setIndexName(e.target.value)}
                    className="w-full border rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/30">
                    <option value="">Choose an index…</option>
                    {indices.map(i => <option key={i} value={i}>{i}</option>)}
                  </select>
                </div>
                <div className="flex-1 space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Search</label>
                  <div className="flex gap-2">
                    <Input
                      value={queryParam}
                      onChange={e => setQueryParam(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && runQuery()}
                      placeholder={indexName ? `What are you looking for in ${indexName}?` : "Select an index first…"}
                      className="flex-1 h-9"
                      disabled={!indexName}
                    />
                    <Button onClick={runQuery} disabled={running || !indexName} className="shrink-0 h-9 px-5">
                      {running
                        ? <><div className="w-3 h-3 border border-white/40 border-t-white rounded-full animate-spin mr-1.5" />Running…</>
                        : <><Play className="w-3.5 h-3.5 mr-1.5" />Run</>}
                    </Button>
                  </div>
                </div>
              </div>

              {indexName && (
                <div className="flex items-center gap-3 text-xs text-muted-foreground pt-0.5">
                  {fieldsLoading
                    ? <><RefreshCw className="w-3 h-3 animate-spin" /> Loading schema…</>
                    : fields.length > 0
                    ? <span className="text-green-600 font-medium">✓ {fields.length} fields loaded from index</span>
                    : null}
                  <span className="ml-auto">Press Enter or click Run to execute</span>
                </div>
              )}
            </div>

            {/* Tabs */}
            <div className="flex gap-1 bg-muted/30 p-1 rounded-lg w-fit">
              {([["builder", "Builder", FileText], ["json", "JSON", Code2], ["template", "Mustache Template", Sparkles]] as const).map(([t, label, Icon]) => (
                <button key={t} onClick={() => setActiveTab(t)}
                  className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all",
                    activeTab === t ? "bg-white shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  <Icon className="w-3.5 h-3.5" />{label}
                </button>
              ))}
            </div>

            {activeTab === "builder" && (
              <div className="space-y-3">
                {/* Search fields */}
                <div className="bg-white rounded-xl border p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold">Search Fields</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Which fields to search across, with optional relevance boost</p>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs"
                      onClick={() => setSearchFields(prev => [...prev, { field: "", boost: 1 }])}>
                      <Plus className="w-3 h-3 mr-1" /> Add field
                    </Button>
                  </div>
                  {searchFields.length === 0
                    ? <p className="text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-4 text-center">
                        {indexName ? "No fields yet — add one above or wait for auto-populate" : "Select an index to auto-load fields"}
                      </p>
                    : (
                    <div className="space-y-2">
                      {searchFields.map((sf, i) => (
                        <div key={i} className="flex gap-2 items-center bg-muted/20 rounded-lg px-3 py-2">
                          <select value={sf.field}
                            onChange={e => setSearchFields(prev => prev.map((x, j) => j === i ? { ...x, field: e.target.value } : x))}
                            className="flex-1 border rounded-md px-2 py-1 text-sm bg-white">
                            <option value="">Pick a field…</option>
                            {textFields.map(f => <option key={f.name} value={f.name}>{f.name} ({f.type})</option>)}
                          </select>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-muted-foreground">Boost</span>
                            <select value={sf.boost}
                              onChange={e => setSearchFields(prev => prev.map((x, j) => j === i ? { ...x, boost: Number(e.target.value) } : x))}
                              className="border rounded px-1.5 py-1 text-sm bg-white w-16">
                              {[0.5, 1, 1.5, 2, 3, 5].map(v => <option key={v} value={v}>{v}×</option>)}
                            </select>
                          </div>
                          <button onClick={() => setSearchFields(prev => prev.filter((_, j) => j !== i))}
                            className="p-1 hover:bg-destructive/10 rounded shrink-0">
                            <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Filters */}
                <div className="bg-white rounded-xl border p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold">Filters</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Narrow results by field values (doesn't affect relevance score)</p>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs"
                      onClick={() => setFilters(prev => [...prev, { field: "", op: "is", value: "" }])}>
                      <Plus className="w-3 h-3 mr-1" /> Add filter
                    </Button>
                  </div>
                  {filters.length === 0
                    ? <p className="text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-4 text-center">
                        No filters — results include all documents from the index
                      </p>
                    : (
                    <div className="space-y-2">
                      {filters.map((f, i) => (
                        <div key={i} className="flex gap-2 items-center bg-muted/20 rounded-lg px-3 py-2">
                          {/* Field dropdown */}
                          <select value={f.field}
                            onChange={e => {
                              const field = e.target.value;
                              setFilters(prev => prev.map((x, j) => j === i ? { ...x, field, value: "" } : x));
                              loadFilterValues(i, field);
                            }}
                            className="flex-1 border rounded-md px-2 py-1 text-sm bg-white min-w-0">
                            <option value="">Pick a field…</option>
                            {filterableFields.map(x => <option key={x.name} value={x.name}>{x.name} ({x.type})</option>)}
                          </select>
                          {/* Operator */}
                          <select value={f.op}
                            onChange={e => setFilters(prev => prev.map((x, j) => j === i ? { ...x, op: e.target.value as FilterRow["op"] } : x))}
                            className="border rounded-md px-2 py-1 text-sm bg-white w-14 shrink-0">
                            {OPS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </select>
                          {/* Value — dropdown if we have suggestions, text otherwise */}
                          {filterValues[i]?.length > 0
                            ? (
                              <select value={f.value}
                                onChange={e => setFilters(prev => prev.map((x, j) => j === i ? { ...x, value: e.target.value } : x))}
                                className="flex-1 border rounded-md px-2 py-1 text-sm bg-white min-w-0">
                                <option value="">Any value…</option>
                                {filterValues[i].map(v => <option key={v} value={v}>{v}</option>)}
                              </select>
                            ) : (
                              <Input value={f.value} placeholder="value"
                                onChange={e => setFilters(prev => prev.map((x, j) => j === i ? { ...x, value: e.target.value } : x))}
                                className="flex-1 text-sm min-w-0" />
                            )}
                          <button onClick={() => setFilters(prev => prev.filter((_, j) => j !== i))}
                            className="p-1 hover:bg-destructive/10 rounded shrink-0">
                            <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sort + Size */}
                <div className="bg-white rounded-xl border p-4">
                  <h3 className="text-sm font-semibold mb-3">Sort & Results</h3>
                  <div className="flex gap-3 flex-wrap">
                    <div className="space-y-1 flex-1 min-w-32">
                      <label className="text-xs text-muted-foreground font-medium">Sort by</label>
                      <select value={sortField} onChange={e => setSortField(e.target.value)}
                        className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white">
                        <option value="">Relevance score</option>
                        {sortableFields.map(f => <option key={f.name} value={f.name}>{f.name} ({f.type})</option>)}
                      </select>
                    </div>
                    {sortField && (
                      <div className="space-y-1 w-32 shrink-0">
                        <label className="text-xs text-muted-foreground font-medium">Direction</label>
                        <select value={sortOrder} onChange={e => setSortOrder(e.target.value as "asc" | "desc")}
                          className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white">
                          <option value="asc">A → Z / Old → New</option>
                          <option value="desc">Z → A / New → Old</option>
                        </select>
                      </div>
                    )}
                    <div className="space-y-1 w-24 shrink-0">
                      <label className="text-xs text-muted-foreground font-medium">Results per page</label>
                      <select value={size} onChange={e => setSize(Number(e.target.value))}
                        className="w-full border rounded-lg px-2 py-1.5 text-sm bg-white">
                        {[5, 10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Aggregations (optional) */}
                <div className="bg-white rounded-xl border">
                  <button className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold"
                    onClick={() => setShowAggs(!showAggs)}>
                    <span>Aggregations <span className="text-xs font-normal text-muted-foreground ml-1">— facets & date breakdowns (optional)</span></span>
                    {showAggs ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                  </button>
                  {showAggs && (
                    <div className="border-t p-4 space-y-3">
                      <Button size="sm" variant="outline" className="h-7 text-xs"
                        onClick={() => setAggs(prev => [...prev, { field: "", type: "terms", label: "" }])}>
                        <Plus className="w-3 h-3 mr-1" /> Add aggregation
                      </Button>
                      {aggs.length === 0
                        ? <p className="text-xs text-muted-foreground">Add an aggregation to get facet counts alongside results.</p>
                        : aggs.map((a, i) => (
                          <div key={i} className="flex gap-2 items-center bg-muted/20 rounded-lg px-3 py-2">
                            <select value={a.field}
                              onChange={e => setAggs(prev => prev.map((x, j) => j === i ? { ...x, field: e.target.value } : x))}
                              className="flex-1 border rounded-md px-2 py-1 text-sm bg-white">
                              <option value="">Pick a field…</option>
                              {filterableFields.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}
                            </select>
                            <select value={a.type}
                              onChange={e => setAggs(prev => prev.map((x, j) => j === i ? { ...x, type: e.target.value as AggRow["type"] } : x))}
                              className="border rounded-md px-2 py-1 text-sm bg-white w-36 shrink-0">
                              <option value="terms">Terms (top values)</option>
                              <option value="date_histogram">Date histogram</option>
                            </select>
                            <Input value={a.label} placeholder="Label (optional)"
                              onChange={e => setAggs(prev => prev.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                              className="w-32 text-xs shrink-0" />
                            <button onClick={() => setAggs(prev => prev.filter((_, j) => j !== i))}
                              className="p-1 hover:bg-destructive/10 rounded shrink-0">
                              <Trash2 className="w-3.5 h-3.5 text-muted-foreground" />
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "json" && (
              <div className="bg-white rounded-xl border p-4 space-y-2">
                <p className="text-xs text-muted-foreground">Edit the raw Elasticsearch query body directly.</p>
                <textarea value={rawJson} onChange={e => setRawJson(e.target.value)}
                  className="w-full font-mono text-xs border rounded-lg p-3 bg-gray-950 text-green-400 h-80 resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                  spellCheck={false} />
              </div>
            )}

            {activeTab === "template" && (
              <div className="bg-white rounded-xl border p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Mustache Template</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Use <code className="bg-muted px-1 rounded">{"{{variable}}"}</code> placeholders — pass values at runtime via the ES search template API.
                  </p>
                </div>
                <pre className="font-mono text-xs bg-gray-950 text-green-400 rounded-lg p-4 overflow-x-auto whitespace-pre">{mustache}</pre>
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-xs space-y-1">
                  <p className="font-semibold text-blue-800">Template Parameters</p>
                  <p className="text-blue-700"><code className="bg-blue-100 px-1 rounded">{"{{query}}"}</code> — the search string</p>
                  <p className="text-blue-700"><code className="bg-blue-100 px-1 rounded">{"{{size}}"}</code> — results per page (default: 10)</p>
                  <p className="text-blue-700"><code className="bg-blue-100 px-1 rounded">{"{{from}}"}</code> — pagination offset (default: 0)</p>
                  {filters.filter(f => f.field).map(f => (
                    <p key={f.field} className="text-blue-700">
                      <code className="bg-blue-100 px-1 rounded">{`{{${f.field}}}`}</code> — filter value for {f.field}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Save */}
            <div className="bg-white rounded-xl border p-4">
              <h3 className="text-sm font-semibold mb-3">Save as Template</h3>
              <div className="flex gap-2 items-center">
                <Input value={templateName} onChange={e => setTemplateName(e.target.value)}
                  placeholder="Give this template a name…" className="flex-1" />
                <Button onClick={saveTemplate} disabled={saving || !indexName} className="shrink-0">
                  <Save className="w-3.5 h-3.5 mr-1.5" />{saving ? "Saving…" : "Save Template"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Saved as a Mustache template compatible with the Elasticsearch Search Template API.
              </p>
            </div>
          </div>

          {/* Results panel */}
          <div className="w-96 border-l bg-muted/10 flex flex-col overflow-hidden shrink-0">
            <div className="p-4 border-b bg-white">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Results</p>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!results && !resultError && !running && (
                <div className="text-center pt-12 text-muted-foreground">
                  <FlaskConical className="w-10 h-10 mx-auto mb-3 opacity-20" />
                  <p className="text-sm font-medium">Run a query to see results</p>
                  <p className="text-xs mt-1 opacity-70">Configure your search above and press Run</p>
                </div>
              )}

              {running && (
                <div className="text-center pt-12 text-muted-foreground">
                  <div className="w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-sm">Executing query…</p>
                </div>
              )}

              {resultError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-red-700 mb-1">Query error</p>
                  <pre className="text-xs text-red-600 whitespace-pre-wrap font-mono">{resultError}</pre>
                </div>
              )}

              {results && (
                <>
                  {/* Stats */}
                  <div className="bg-white border rounded-xl px-4 py-3 flex items-center gap-4">
                    <div>
                      <span className="text-2xl font-bold text-foreground">{results.total.toLocaleString()}</span>
                      <span className="text-sm text-muted-foreground ml-1.5">hits</span>
                    </div>
                    <div className="h-8 w-px bg-border" />
                    <div>
                      <span className="text-lg font-semibold text-foreground">{results.took}ms</span>
                      <span className="text-xs text-muted-foreground ml-1">latency</span>
                    </div>
                    {sortField && (
                      <>
                        <div className="h-8 w-px bg-border" />
                        <span className="text-xs text-muted-foreground">sorted by {sortField}</span>
                      </>
                    )}
                  </div>

                  {/* Aggregation results */}
                  {results.aggs && Object.keys(results.aggs).length > 0 && (
                    <div className="bg-white border rounded-xl p-3 space-y-3">
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Aggregations</p>
                      {Object.entries(results.aggs).map(([key, val]) => {
                        const buckets = (val as { buckets?: { key: string; doc_count: number }[] })?.buckets;
                        if (!buckets) return null;
                        const topCount = buckets[0]?.doc_count ?? 1;
                        return (
                          <div key={key}>
                            <p className="text-xs font-medium mb-1.5">{key}</p>
                            <div className="space-y-1">
                              {buckets.slice(0, 8).map(b => (
                                <div key={b.key} className="flex items-center gap-2">
                                  <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden shrink-0">
                                    <div className="h-full bg-primary/50 rounded-full" style={{ width: `${(b.doc_count / topCount) * 100}%` }} />
                                  </div>
                                  <span className="text-xs truncate flex-1">{b.key}</span>
                                  <span className="text-xs text-muted-foreground shrink-0">{b.doc_count}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Hit cards */}
                  <div className="space-y-2">
                    {results.hits.map((hit, i) => (
                      <HitCard key={hit.id} hit={hit} index={i} maxScore={maxScore} />
                    ))}
                  </div>

                  {results.total > results.hits.length && (
                    <p className="text-xs text-center text-muted-foreground pb-2">
                      Showing {results.hits.length} of {results.total.toLocaleString()} results
                    </p>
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
