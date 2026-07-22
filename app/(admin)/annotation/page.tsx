"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Tags,
  Plus,
  X,
  Play,
  AlertTriangle,
  Sparkles,
  Database,
  Loader2,
} from "lucide-react";

type Entity = {
  text: string;
  label: string;
  start: number;
  end: number;
  score?: number;
};

type ZeroShotResult = {
  label: string;
  score: number;
};

type BusinessRule = {
  id: string;
  name: string;
  pattern: string;
  label: string;
  type: "regex" | "dictionary";
};

const ENTITY_COLORS: Record<string, string> = {
  PER: "bg-blue-200 text-blue-900",
  LOC: "bg-green-200 text-green-900",
  ORG: "bg-purple-200 text-purple-900",
  MISC: "bg-orange-200 text-orange-900",
  DATE: "bg-yellow-200 text-yellow-900",
  MED: "bg-red-200 text-red-900",
  DRUG: "bg-pink-200 text-pink-900",
  MONEY: "bg-teal-200 text-teal-900",
};

const DEFAULT_RULES: BusinessRule[] = [
  { id: "r1", name: "Health plan names", pattern: "Fidelis Care|Wellcare|FidelisCare|WellCare", label: "ORG", type: "dictionary" },
  { id: "r2", name: "NY plan programs", pattern: "Medicaid|Essential Plan|Child Health Plus|HealthierLife|HARP|Ambetter", label: "MED", type: "dictionary" },
  { id: "r3", name: "Medicare programs", pattern: "Medicare|Medicaid|Wellcare Medicare|Spendables|Over-the-Counter", label: "MED", type: "dictionary" },
  { id: "r4", name: "Member actions", pattern: "Member Online Portal|Provider Access Online|Find a Doctor|Renew Coverage", label: "MISC", type: "dictionary" },
  { id: "r5", name: "New York state", pattern: "\\b(New York|NYS|NY|Brooklyn|Bronx|Manhattan|Queens|Staten Island)\\b", label: "LOC", type: "regex" },
];

const DEFAULT_INDEX = "web-www-fideliscare-org";

function applyRules(text: string, rules: BusinessRule[]): Entity[] {
  const entities: Entity[] = [];
  for (const rule of rules) {
    try {
      const re = new RegExp(rule.pattern, "gi");
      let m;
      while ((m = re.exec(text)) !== null) {
        entities.push({ text: m[0], label: rule.label, start: m.index, end: m.index + m[0].length });
      }
    } catch {}
  }
  return entities;
}

function highlightEntities(text: string, entities: Entity[]) {
  if (!entities.length) return <span>{text}</span>;
  const sorted = [...entities].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const ent of sorted) {
    if (ent.start > cursor) parts.push(<span key={cursor}>{text.slice(cursor, ent.start)}</span>);
    const color = ENTITY_COLORS[ent.label] ?? "bg-gray-200 text-gray-800";
    parts.push(
      <mark
        key={ent.start}
        className={`${color} rounded px-0.5 mx-0.5 font-medium text-xs`}
        title={`${ent.label}${ent.score ? ` (${(ent.score * 100).toFixed(0)}%)` : ""}`}
      >
        {ent.text}
        <sup className="ml-0.5 text-[10px] opacity-70">{ent.label}</sup>
      </mark>
    );
    cursor = ent.end;
  }
  if (cursor < text.length) parts.push(<span key="end">{text.slice(cursor)}</span>);
  return <>{parts}</>;
}

export default function AnnotationPage() {
  const [text, setText] = useState(
    "Fidelis Care offers Medicaid Managed Care, Essential Plan, Child Health Plus, and HealthierLife HARP coverage to members in New York. Members can renew coverage, find a doctor, and manage pharmacy benefits through the Member Online Portal."
  );
  const [nerModel, setNerModel] = useState("elastic__distilbert-base-uncased-finetuned-conll03-english");
  const [zeroShotModel, setZeroShotModel] = useState("cross-encoder__nli-deberta-v3-large");
  const [nerEntities, setNerEntities] = useState<Entity[]>([]);
  const [ruleEntities, setRuleEntities] = useState<Entity[]>([]);
  const [zeroShotLabels, setZeroShotLabels] = useState(
    "medicaid-eligibility, plan-benefits, provider-search, drug-coverage, behavioral-health, member-portal, renewal"
  );
  const [zeroShotResults, setZeroShotResults] = useState<ZeroShotResult[]>([]);
  const [rules, setRules] = useState<BusinessRule[]>(DEFAULT_RULES);
  const [nerLoading, setNerLoading] = useState(false);
  const [zsLoading, setZsLoading] = useState(false);
  const [nerError, setNerError] = useState<string | null>(null);
  const [zsError, setZsError] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(true);
  const [activeTab, setActiveTab] = useState<"ner" | "zeroshot" | "rules">("ner");
  const [newRule, setNewRule] = useState({ name: "", pattern: "", label: "", type: "regex" as "regex" | "dictionary" });

  // Index selector state
  const [indices, setIndices] = useState<string[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(DEFAULT_INDEX);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [loadedDocTitle, setLoadedDocTitle] = useState<string | null>(null);

  // Fetch indices on mount
  useEffect(() => {
    fetch("/api/indices")
      .then((r) => r.json())
      .then((data) => {
        const raw = Array.isArray(data) ? data : (data?.indices ?? []);
        const list: string[] = raw.map((d: string | { name: string }) =>
          typeof d === "string" ? d : d.name
        );
        setIndices(list);
        if (!list.includes(DEFAULT_INDEX) && list.length > 0) {
          setSelectedIndex(list[0]);
        }
      })
      .catch(() => {});
  }, []);

  // Auto-load a sample doc from the default index on mount
  useEffect(() => {
    loadSampleDoc(DEFAULT_INDEX);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSampleDoc(indexName: string) {
    setLoadingDoc(true);
    setLoadedDocTitle(null);
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: "*", indexName, hitsPerPage: 1 }),
      });
      const data = await res.json();
      const hit = data?.hits?.[0] ?? data?.results?.[0];
      if (hit) {
        const src = hit._source ?? hit;
        const title = src.title ?? src.name ?? "";
        const description = src.description ?? "";
        const body = src.body ?? src.content ?? src.text ?? "";
        const combined = [description, body].filter(Boolean).join("\n\n").trim();
        if (combined) {
          setText(combined.slice(0, 1200));
          setNerEntities([]);
          setRuleEntities([]);
          setZeroShotResults([]);
          setLoadedDocTitle(title || indexName);
        }
      }
    } catch {}
    setLoadingDoc(false);
  }

  const allEntities = [...nerEntities, ...ruleEntities];

  async function runNER() {
    setNerLoading(true);
    setNerError(null);
    try {
      const res = await fetch("/api/annotation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "annotate", text, modelId: nerModel }),
      });
      const data = await res.json();
      if (data.error) {
        setNerError(data.error);
      } else {
        const hits = data.inference_results?.[0]?.entities ?? [];
        const entities: Entity[] = hits.map((h: Record<string, unknown>) => ({
          text: (h.entity as string),
          label: ((h.class_name as string) ?? "").toUpperCase(),
          start: (h.start_pos as number) ?? 0,
          end: (h.end_pos as number) ?? 0,
          score: (h.class_probability as number),
        }));
        setNerEntities(entities);
      }
    } catch (e) {
      setNerError(String(e));
    }
    setNerLoading(false);
  }

  async function runZeroShot() {
    setZsLoading(true);
    setZsError(null);
    const labels = zeroShotLabels.split(",").map((l) => l.trim()).filter(Boolean);
    try {
      const res = await fetch("/api/annotation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "classify", text, modelId: zeroShotModel, labels }),
      });
      const data = await res.json();
      if (data.error) {
        setZsError(data.error);
      } else {
        const r = data.inference_results?.[0] ?? {};
        const top = (r.top_classes ?? []).map((c: Record<string, unknown>) => ({
          label: c.class_name as string,
          score: c.class_probability as number,
        }));
        setZeroShotResults(top);
      }
    } catch (e) {
      setZsError(String(e));
    }
    setZsLoading(false);
  }

  function runRules() {
    setRuleEntities(applyRules(text, rules));
  }

  function addRule() {
    if (!newRule.pattern || !newRule.label) return;
    setRules((r) => [
      ...r,
      { ...newRule, id: crypto.randomUUID(), name: newRule.name || newRule.label },
    ]);
    setNewRule({ name: "", pattern: "", label: "", type: "regex" });
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="NER & Annotation Studio"
        description="Named entity recognition, zero-shot classification, and business rule annotators"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "NER & Annotation" }]}
      />

      <div className="flex-1 overflow-hidden flex gap-0">
        {/* Left: controls */}
        <div className="w-80 border-r flex flex-col overflow-y-auto">
          {/* Tab bar */}
          <div className="flex border-b">
            {(["ner", "zeroshot", "rules"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setActiveTab(t)}
                className={`flex-1 py-2 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === t
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {t === "ner" ? "NER" : t === "zeroshot" ? "Zero-Shot" : "Rules"}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-4 flex-1">
            {activeTab === "ner" && (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-medium">NER Model</label>
                  <select
                    className="w-full text-xs border rounded p-2 bg-background"
                    value={nerModel}
                    onChange={(e) => setNerModel(e.target.value)}
                  >
                    <option value="elastic__distilbert-base-uncased-finetuned-conll03-english">
                      elastic/distilbert-base-uncased (CoNLL-03)
                    </option>
                    <option value="dslim__bert-base-ner">dslim/bert-base-NER</option>
                  </select>
                  <p className="text-xs text-muted-foreground">
                    Detects PER, LOC, ORG, MISC. Model must be deployed in Elasticsearch first.
                  </p>
                </div>
                <Button onClick={runNER} disabled={nerLoading} className="w-full" size="sm">
                  <Play className="w-3.5 h-3.5 mr-1.5" />
                  {nerLoading ? "Running NER..." : "Run NER"}
                </Button>
                {nerError && (
                  <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-700">
                    <AlertTriangle className="w-3 h-3 inline mr-1" />
                    {nerError.includes("license") || nerError.includes("platinum")
                      ? "NER requires Platinum license + deployed model."
                      : nerError}
                  </div>
                )}
              </>
            )}

            {activeTab === "zeroshot" && (
              <>
                <div className="space-y-2">
                  <label className="text-xs font-medium">Zero-Shot Model</label>
                  <select
                    className="w-full text-xs border rounded p-2 bg-background"
                    value={zeroShotModel}
                    onChange={(e) => setZeroShotModel(e.target.value)}
                  >
                    <option value="cross-encoder__nli-deberta-v3-large">
                      cross-encoder/nli-deberta-v3-large
                    </option>
                    <option value="facebook__bart-large-mnli">facebook/bart-large-mnli</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium">Candidate Labels</label>
                  <Textarea
                    className="text-xs h-20"
                    value={zeroShotLabels}
                    onChange={(e) => setZeroShotLabels(e.target.value)}
                    placeholder="medical, insurance, legal, finance"
                  />
                  <p className="text-xs text-muted-foreground">Comma-separated labels. No training data needed.</p>
                </div>
                <Button onClick={runZeroShot} disabled={zsLoading} className="w-full" size="sm">
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  {zsLoading ? "Classifying..." : "Run Zero-Shot"}
                </Button>
                {zsError && (
                  <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-700">
                    <AlertTriangle className="w-3 h-3 inline mr-1" />
                    {zsError.includes("license") ? "Zero-shot requires Platinum + deployed model." : zsError}
                  </div>
                )}
                {zeroShotResults.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium">Classification Results</p>
                    {zeroShotResults.map((r) => (
                      <div key={r.label} className="flex items-center gap-2">
                        <div className="flex-1 text-xs">{r.label}</div>
                        <div className="w-24 bg-muted rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-primary h-full rounded-full"
                            style={{ width: `${(r.score * 100).toFixed(0)}%` }}
                          />
                        </div>
                        <div className="text-xs text-muted-foreground w-10 text-right">
                          {(r.score * 100).toFixed(0)}%
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === "rules" && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium">Business Rules</label>
                    <Button variant="outline" size="sm" className="h-6 text-xs" onClick={runRules}>
                      <Play className="w-3 h-3 mr-1" />
                      Apply
                    </Button>
                  </div>
                  {rules.map((rule) => (
                    <div key={rule.id} className="border rounded p-2 space-y-1 bg-background">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-medium">{rule.name}</span>
                        <button
                          onClick={() => setRules((r) => r.filter((x) => x.id !== rule.id))}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="text-xs text-muted-foreground font-mono truncate">{rule.pattern}</div>
                      <div className="flex gap-1">
                        <span className={`text-xs px-1 rounded ${ENTITY_COLORS[rule.label] ?? "bg-gray-100"}`}>
                          {rule.label}
                        </span>
                        <span className="text-xs text-muted-foreground">{rule.type}</span>
                      </div>
                    </div>
                  ))}

                  {/* Add rule form */}
                  <div className="border-t pt-3 space-y-2">
                    <p className="text-xs font-medium">Add Rule</p>
                    <Input
                      className="h-7 text-xs"
                      placeholder="Rule name"
                      value={newRule.name}
                      onChange={(e) => setNewRule((r) => ({ ...r, name: e.target.value }))}
                    />
                    <Input
                      className="h-7 text-xs font-mono"
                      placeholder="Pattern (regex or dictionary)"
                      value={newRule.pattern}
                      onChange={(e) => setNewRule((r) => ({ ...r, pattern: e.target.value }))}
                    />
                    <div className="flex gap-2">
                      <Input
                        className="h-7 text-xs flex-1"
                        placeholder="Label (e.g. DRUG)"
                        value={newRule.label}
                        onChange={(e) => setNewRule((r) => ({ ...r, label: e.target.value.toUpperCase() }))}
                      />
                      <select
                        className="h-7 text-xs border rounded px-1 bg-background"
                        value={newRule.type}
                        onChange={(e) => setNewRule((r) => ({ ...r, type: e.target.value as "regex" | "dictionary" }))}
                      >
                        <option value="regex">Regex</option>
                        <option value="dictionary">Dict</option>
                      </select>
                    </div>
                    <Button size="sm" variant="outline" className="w-full h-7 text-xs" onClick={addRule}>
                      <Plus className="w-3 h-3 mr-1" /> Add Rule
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right: document view */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Index selector + text input */}
          <div className="border-b p-4 space-y-3">
            {/* Index selector row */}
            <div className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <select
                className="text-xs border rounded px-2 py-1 bg-background flex-1 max-w-xs"
                value={selectedIndex}
                onChange={(e) => setSelectedIndex(e.target.value)}
              >
                {indices.length === 0 && (
                  <option value={DEFAULT_INDEX}>{DEFAULT_INDEX}</option>
                )}
                {indices.map((idx) => (
                  <option key={idx} value={idx}>{idx}</option>
                ))}
              </select>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={loadingDoc}
                onClick={() => loadSampleDoc(selectedIndex)}
              >
                {loadingDoc ? (
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                ) : (
                  <Database className="w-3 h-3 mr-1" />
                )}
                Load from Index
              </Button>
              {loadedDocTitle && (
                <span className="text-xs text-muted-foreground truncate max-w-[200px]" title={loadedDocTitle}>
                  Loaded: {loadedDocTitle}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <label className="text-xs font-medium">Document Text</label>
              <div className="flex gap-1">
                {[
                  "Fidelis Care offers Medicaid Managed Care, Essential Plan, Child Health Plus, and HealthierLife HARP coverage to members in New York. Members can renew coverage, find a doctor, and manage pharmacy benefits through the Member Online Portal.",
                  "Wellcare Medicare provides prescription drug information, Medicare Resources, and Wellcare Spendables Over-the-Counter benefits to eligible members in New York State. Enroll today through the Member Portal.",
                  "Fidelis Care members in Brooklyn, Bronx, Manhattan, Queens, and Staten Island can access year-round health insurance through the Essential Plan and Medicaid Managed Care programs offered by Fidelis Care and Ambetter.",
                ].map((sample, i) => (
                  <button
                    key={i}
                    onClick={() => { setText(sample); setNerEntities([]); setRuleEntities([]); setZeroShotResults([]); setLoadedDocTitle(null); }}
                    className="text-xs px-2 py-0.5 rounded bg-muted hover:bg-accent"
                  >
                    Sample {i + 1}
                  </button>
                ))}
              </div>
            </div>
            <Textarea
              className="text-sm h-20 resize-none"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setNerEntities([]);
                setRuleEntities([]);
                setZeroShotResults([]);
              }}
            />
          </div>

          {/* Highlighted output */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="bg-background border rounded-lg p-4">
              <p className="text-xs font-medium mb-3 text-muted-foreground">ANNOTATION PREVIEW</p>
              <div className="text-sm leading-8">{highlightEntities(text, allEntities)}</div>
            </div>

            {/* Legend */}
            {allEntities.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">ENTITIES FOUND</p>
                <div className="flex flex-wrap gap-2">
                  {Array.from(new Set(allEntities.map((e) => e.label))).map((label) => (
                    <div key={label} className="flex items-center gap-1.5">
                      <span className={`text-xs px-2 py-0.5 rounded font-medium ${ENTITY_COLORS[label] ?? "bg-gray-200"}`}>
                        {label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {allEntities.filter((e) => e.label === label).length}x
                      </span>
                    </div>
                  ))}
                </div>
                <div className="border rounded overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left px-3 py-1.5 font-medium">Text</th>
                        <th className="text-left px-3 py-1.5 font-medium">Label</th>
                        <th className="text-left px-3 py-1.5 font-medium">Source</th>
                        <th className="text-left px-3 py-1.5 font-medium">Confidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allEntities.map((e, i) => (
                        <tr key={i} className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                          <td className="px-3 py-1.5 font-medium">{e.text}</td>
                          <td className="px-3 py-1.5">
                            <span className={`px-1.5 py-0.5 rounded ${ENTITY_COLORS[e.label] ?? "bg-gray-100"}`}>
                              {e.label}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {e.score !== undefined ? "ML Model" : "Business Rule"}
                          </td>
                          <td className="px-3 py-1.5 text-muted-foreground">
                            {e.score !== undefined ? `${(e.score * 100).toFixed(0)}%` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {allEntities.length === 0 && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                <Tags className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p>Run NER or apply rules to see entity annotations</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
