"use client";

import { useState, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ScrollText,
  Plus,
  Trash2,
  Play,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Check,
  X,
  ArrowRight,
  AlertTriangle,
  Zap,
  Search,
} from "lucide-react";

type Condition = {
  type: "exact_match" | "contains" | "regex";
  value: string;
};

type Action = {
  type: "boost_ids" | "filter" | "redirect" | "inject_term" | "pin_to_top" | "exclude_ids";
  value: string;
  boost?: number;
};

type QueryRule = {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  condition: Condition;
  actions: Action[];
  createdAt: string;
};

const DEFAULT_RULES: QueryRule[] = [
  {
    id: "rule-1",
    name: "Medicaid Plan Boost",
    enabled: true,
    priority: 1,
    condition: { type: "contains", value: "medicaid" },
    actions: [
      { type: "boost_ids", value: "medicaid-managed-care,essential-plan", boost: 2.5 },
      { type: "inject_term", value: "enrollment coverage eligibility" }
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: "rule-2",
    name: "Provider Search Inject",
    enabled: true,
    priority: 2,
    condition: { type: "contains", value: "doctor" },
    actions: [
      { type: "pin_to_top", value: "provider-search-page" },
      { type: "inject_term", value: "in-network specialist" }
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: "rule-3",
    name: "HARP Program Filter",
    enabled: true,
    priority: 3,
    condition: { type: "regex", value: "HARP|behavioral|substance use" },
    actions: [
      { type: "filter", value: "program:HARP" },
      { type: "boost_ids", value: "harp-program,healthierlife", boost: 3.0 }
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: "rule-4",
    name: "Renewal Deadline Redirect",
    enabled: true,
    priority: 4,
    condition: { type: "contains", value: "renew" },
    actions: [
      { type: "redirect", value: "/renew-coverage" },
      { type: "boost_ids", value: "renewal-guide,annual-renewal", boost: 2.0 }
    ],
    createdAt: new Date().toISOString(),
  },
  {
    id: "rule-5",
    name: "Child Health Plus Eligibility",
    enabled: false,
    priority: 5,
    condition: { type: "contains", value: "child health" },
    actions: [
      { type: "pin_to_top", value: "chp-eligibility" },
      { type: "inject_term", value: "CHP Child Health Plus under-19" }
    ],
    createdAt: new Date().toISOString(),
  },
];

const ACTION_LABELS: Record<string, string> = {
  boost_ids: "Boost IDs",
  filter: "Inject Filter",
  redirect: "Redirect",
  inject_term: "Inject Term",
  pin_to_top: "Pin to Top",
  exclude_ids: "Exclude IDs",
};

const ACTION_COLORS: Record<string, string> = {
  boost_ids: "bg-green-100 text-green-800",
  filter: "bg-blue-100 text-blue-800",
  redirect: "bg-orange-100 text-orange-800",
  inject_term: "bg-purple-100 text-purple-800",
  pin_to_top: "bg-yellow-100 text-yellow-800",
  exclude_ids: "bg-red-100 text-red-800",
};

const COND_LABELS: Record<string, string> = {
  exact_match: "Exact match",
  contains: "Contains",
  regex: "Regex",
};

export default function RulesEnginePage() {
  const [rules, setRules] = useState<QueryRule[]>(DEFAULT_RULES);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [testQuery, setTestQuery] = useState("how to enroll in medicaid new york");
  const [testResults, setTestResults] = useState<QueryRule[]>([]);
  const [creating, setCreating] = useState(false);
  const [newRule, setNewRule] = useState<Partial<QueryRule>>({
    name: "",
    enabled: true,
    priority: 10,
    condition: { type: "contains", value: "" },
    actions: [{ type: "inject_term", value: "" }],
  });

  useEffect(() => {
    fetch("/api/rules-engine")
      .then((r) => r.json())
      .then((data) => {
        if (!data.error && Array.isArray(data) && data.length > 0) {
          // Merge: keep defaults that aren't overridden by API, append any new API rules
          const apiIds = new Set(data.map((r: QueryRule) => r.id));
          const merged = [
            ...DEFAULT_RULES.filter((r) => !apiIds.has(r.id)),
            ...data,
          ].sort((a, b) => a.priority - b.priority);
          setRules(merged);
        } else {
          setRules(DEFAULT_RULES);
        }
        setLoading(false);
      })
      .catch(() => {
        setRules(DEFAULT_RULES);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const query = "how to enroll in medicaid new york";
      const triggered = rules.filter((rule) => {
        if (!rule.enabled) return false;
        const q = query.toLowerCase();
        const v = rule.condition.value;
        if (rule.condition.type === "exact_match") return q === v.toLowerCase();
        if (rule.condition.type === "contains") return q.includes(v.toLowerCase());
        if (rule.condition.type === "regex") {
          try { return new RegExp(v, "i").test(q); } catch { return false; }
        }
        return false;
      });
      setTestResults(triggered);
    }, 200);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveRule() {
    if (!newRule.name || !newRule.condition?.value) return;
    const rule: QueryRule = {
      id: crypto.randomUUID(),
      name: newRule.name!,
      enabled: newRule.enabled ?? true,
      priority: newRule.priority ?? 10,
      condition: newRule.condition!,
      actions: newRule.actions ?? [],
      createdAt: new Date().toISOString(),
    };
    await fetch("/api/rules-engine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    });
    setRules((r) => [...r, rule].sort((a, b) => a.priority - b.priority));
    setCreating(false);
    setNewRule({
      name: "",
      enabled: true,
      priority: 10,
      condition: { type: "contains", value: "" },
      actions: [{ type: "inject_term", value: "" }],
    });
  }

  async function deleteRule(id: string) {
    await fetch(`/api/rules-engine?id=${id}`, { method: "DELETE" });
    setRules((r) => r.filter((x) => x.id !== id));
  }

  async function toggleRule(rule: QueryRule) {
    const updated = { ...rule, enabled: !rule.enabled };
    await fetch("/api/rules-engine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updated),
    });
    setRules((r) => r.map((x) => (x.id === rule.id ? updated : x)));
  }

  async function testRules() {
    const res = await fetch("/api/rules-engine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test", query: testQuery, rules }),
    });
    const data = await res.json();
    setTestResults(data.triggered ?? []);
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Business Rules Engine"
        description="IF/THEN query rules — boosts, filters, synonym injection, redirects — applied before ML ranking"
        breadcrumbs={[{ label: "ML Intelligence" }, { label: "Rules Engine" }]}
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Add Rule
          </Button>
        }
      />

      <div className="flex-1 overflow-hidden flex gap-0">
        {/* Rules list */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Test bar */}
          <div className="border rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Play className="w-4 h-4 text-primary" />
              <span className="font-medium text-sm">Rule Test Lab</span>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8 font-mono text-sm"
                  value={testQuery}
                  onChange={(e) => setTestQuery(e.target.value)}
                  placeholder="Enter a query to test..."
                  onKeyDown={(e) => e.key === "Enter" && testRules()}
                />
              </div>
              <Button onClick={testRules} size="sm">
                Test Query
              </Button>
            </div>
            {testResults.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-green-700">
                  {testResults.length} rule{testResults.length > 1 ? "s" : ""} triggered:
                </p>
                {testResults.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 text-xs">
                    <Zap className="w-3.5 h-3.5 text-green-600 shrink-0" />
                    <span className="font-medium">{r.name}</span>
                    <ArrowRight className="w-3 h-3 text-muted-foreground" />
                    {r.actions.map((a, i) => (
                      <span
                        key={i}
                        className={`px-1.5 py-0.5 rounded text-xs ${ACTION_COLORS[a.type] ?? "bg-gray-100"}`}
                      >
                        {ACTION_LABELS[a.type]}: {a.value}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ) : testResults.length === 0 && testQuery ? (
              <p className="text-xs text-muted-foreground">
                Click "Test Query" to evaluate rules against this query.
              </p>
            ) : null}
          </div>

          {/* Create rule form */}
          {creating && (
            <div className="border rounded-lg p-4 space-y-4 bg-muted/20">
              <h3 className="font-medium text-sm">New Rule</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Rule Name</label>
                  <Input
                    className="h-8 text-sm"
                    value={newRule.name}
                    onChange={(e) => setNewRule((r) => ({ ...r, name: e.target.value }))}
                    placeholder="Cardiology synonym inject"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Priority</label>
                  <Input
                    className="h-8 text-sm"
                    type="number"
                    value={newRule.priority}
                    onChange={(e) => setNewRule((r) => ({ ...r, priority: Number(e.target.value) }))}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Condition</label>
                <div className="flex gap-2">
                  <select
                    className="h-8 text-xs border rounded px-2 bg-background"
                    value={newRule.condition?.type}
                    onChange={(e) =>
                      setNewRule((r) => ({
                        ...r,
                        condition: { ...r.condition!, type: e.target.value as Condition["type"] },
                      }))
                    }
                  >
                    <option value="exact_match">Exact Match</option>
                    <option value="contains">Contains</option>
                    <option value="regex">Regex</option>
                  </select>
                  <Input
                    className="h-8 text-sm font-mono flex-1"
                    value={newRule.condition?.value}
                    onChange={(e) =>
                      setNewRule((r) => ({
                        ...r,
                        condition: { ...r.condition!, value: e.target.value },
                      }))
                    }
                    placeholder="cardiac"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Action</label>
                <div className="flex gap-2">
                  <select
                    className="h-8 text-xs border rounded px-2 bg-background"
                    value={newRule.actions?.[0]?.type}
                    onChange={(e) =>
                      setNewRule((r) => ({
                        ...r,
                        actions: [{ ...(r.actions?.[0] ?? { value: "" }), type: e.target.value as Action["type"] }],
                      }))
                    }
                  >
                    {Object.entries(ACTION_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <Input
                    className="h-8 text-sm font-mono flex-1"
                    value={newRule.actions?.[0]?.value}
                    onChange={(e) =>
                      setNewRule((r) => ({
                        ...r,
                        actions: [{ ...(r.actions?.[0] ?? { type: "inject_term" }), value: e.target.value }],
                      }))
                    }
                    placeholder="cardiology cardiologist"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={saveRule} disabled={!newRule.name || !newRule.condition?.value}>
                  Save Rule
                </Button>
                <Button size="sm" variant="outline" onClick={() => setCreating(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {/* Rules list */}
          <div className="space-y-2">
            {rules.sort((a, b) => a.priority - b.priority).map((rule) => (
              <div
                key={rule.id}
                className={`border rounded-lg overflow-hidden ${!rule.enabled ? "opacity-60" : ""}`}
              >
                <div
                  className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30"
                  onClick={() => setExpanded(expanded === rule.id ? null : rule.id)}
                >
                  <GripVertical className="w-4 h-4 text-muted-foreground/50 cursor-grab" />
                  <div className="w-6 h-6 rounded bg-muted text-xs flex items-center justify-center font-mono text-muted-foreground">
                    {rule.priority}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">{rule.name}</span>
                      {!rule.enabled && (
                        <span className="text-xs bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
                          disabled
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-xs text-muted-foreground">
                        {COND_LABELS[rule.condition.type]}:{" "}
                        <code className="font-mono">{rule.condition.value}</code>
                      </span>
                      <ArrowRight className="w-3 h-3 text-muted-foreground" />
                      {rule.actions.map((a, i) => (
                        <span
                          key={i}
                          className={`text-xs px-1.5 py-0.5 rounded ${ACTION_COLORS[a.type] ?? "bg-gray-100"}`}
                        >
                          {ACTION_LABELS[a.type]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleRule(rule); }}
                      className="text-muted-foreground hover:text-foreground p-1 rounded"
                      title={rule.enabled ? "Disable" : "Enable"}
                    >
                      {rule.enabled ? <Check className="w-4 h-4 text-green-600" /> : <X className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteRule(rule.id); }}
                      className="text-muted-foreground hover:text-destructive p-1 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {expanded === rule.id ? (
                      <ChevronUp className="w-4 h-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    )}
                  </div>
                </div>

                {expanded === rule.id && (
                  <div className="border-t px-4 py-3 bg-muted/20 space-y-3">
                    <div className="text-xs space-y-2">
                      <div>
                        <span className="font-medium text-muted-foreground">CONDITION</span>
                        <div className="mt-1 font-mono bg-background border rounded px-2 py-1">
                          IF query <strong>{COND_LABELS[rule.condition.type].toLowerCase()}</strong>{" "}
                          <span className="text-primary">"{rule.condition.value}"</span>
                        </div>
                      </div>
                      <div>
                        <span className="font-medium text-muted-foreground">ACTIONS</span>
                        {rule.actions.map((a, i) => (
                          <div key={i} className="mt-1 font-mono bg-background border rounded px-2 py-1 flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded ${ACTION_COLORS[a.type] ?? "bg-gray-100"}`}
                            >
                              {ACTION_LABELS[a.type]}
                            </span>
                            <span className="text-primary">{a.value}</span>
                            {a.boost && <span className="text-muted-foreground">boost={a.boost}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {rules.length === 0 && !creating && (
            <div className="border-2 border-dashed rounded-lg p-12 text-center text-muted-foreground">
              <ScrollText className="w-10 h-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No rules defined yet</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => setCreating(true)}
              >
                Add First Rule
              </Button>
            </div>
          )}
        </div>

        {/* Right sidebar: execution order info */}
        <div className="w-72 border-l overflow-y-auto p-4 space-y-4">
          <p className="font-medium text-sm">Execution Order</p>
          <p className="text-xs text-muted-foreground">
            Rules execute in priority order (lowest first). Lower priority number = runs first.
            Multiple rules can trigger for a single query — all actions are applied.
          </p>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">ACTION TYPES</p>
            {Object.entries(ACTION_LABELS).map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 text-xs">
                <span className={`px-1.5 py-0.5 rounded font-medium ${ACTION_COLORS[k] ?? "bg-gray-100"}`}>
                  {v}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t pt-4 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">PIPELINE POSITION</p>
            <div className="space-y-1">
              {[
                "1. Rules Engine (this)",
                "2. Query Rewrite",
                "3. NER → Filters",
                "4. Intent Classification",
                "5. BM25 / kNN Search",
                "6. ML Reranking",
                "7. Results",
              ].map((s, i) => (
                <div
                  key={i}
                  className={`text-xs px-2 py-1 rounded ${i === 0 ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground"}`}
                >
                  {s}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
