"use client";

import { useState, useEffect, useCallback } from "react";
import { BookOpen, Plus, Trash2, CheckCircle, AlertCircle, ChevronDown, ChevronRight, Sparkles, X } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SynonymGroup, StopwordList } from "@/types";

const INDICES_LIST = ["healthcare-providers", "products", "articles"];

export default function OntologyPage() {
  const [tab, setTab] = useState<"synonyms" | "stopwords">("synonyms");
  const [selectedIndex, setSelectedIndex] = useState("");
  const [indices, setIndices] = useState<string[]>(INDICES_LIST);
  const [synonymGroups, setSynonymGroups] = useState<SynonymGroup[]>([]);
  const [stopwords, setStopwords] = useState<StopwordList[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  // synonym editing
  const [newSynonymTerms, setNewSynonymTerms] = useState("");
  const [newSynonymLabel, setNewSynonymLabel] = useState("");

  // stopword editing
  const [newStopword, setNewStopword] = useState("");
  const [activeStopList, setActiveStopList] = useState<string>("default");

  // AI suggestions
  const [suggesting, setSuggesting] = useState(false);
  const [suggestions, setSuggestions] = useState<{
    domain?: string;
    source?: string;
    synonymGroups?: { label: string; terms: string[] }[];
    stopwords?: string[];
  } | null>(null);

  const showStatus = (type: "success" | "error", msg: string) => {
    setStatus({ type, msg });
    setTimeout(() => setStatus(null), 4000);
  };

  const loadOntology = useCallback(async () => {
    if (!selectedIndex) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/ontology?indexName=${encodeURIComponent(selectedIndex)}`);
      if (res.ok) {
        const data = await res.json();
        setSynonymGroups(data.synonymGroups ?? []);
        setStopwords(data.stopwordLists ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedIndex]);

  useEffect(() => { loadOntology(); }, [loadOntology]);

  // Load index list
  useEffect(() => {
    fetch("/api/indices").then(r => r.ok ? r.json() : []).then((list: {name:string}[] | string[]) => {
      const names = list.map(i => typeof i === "string" ? i : i.name).filter(n => !n.startsWith("."));
      if (names.length) setIndices(names);
    }).catch(() => {});
  }, []);

  async function saveOntology() {
    setSaving(true);
    try {
      await fetch("/api/ontology", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ indexName: selectedIndex, synonymGroups, stopwordLists: stopwords }),
      });
      showStatus("success", "Ontology saved.");
    } catch {
      showStatus("error", "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  async function applyToIndex() {
    setApplying(true);
    try {
      const res = await fetch("/api/ontology/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ indexName: selectedIndex, synonymGroups, stopwordLists: stopwords }),
      });
      const data = await res.json();
      if (res.ok) showStatus("success", "Applied to index successfully.");
      else showStatus("error", data.error ?? "Apply failed.");
    } catch (e) {
      showStatus("error", String(e));
    } finally {
      setApplying(false);
    }
  }

  async function suggestWithAI() {
    setSuggesting(true); setSuggestions(null);
    try {
      const res = await fetch("/api/ontology/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ indexName: selectedIndex }),
      });
      const data = await res.json();
      if (res.ok) setSuggestions(data);
      else showStatus("error", data.error ?? "Suggestion failed.");
    } catch (e) { showStatus("error", String(e)); }
    finally { setSuggesting(false); }
  }

  function acceptSuggestedSynonyms(groups: { label: string; terms: string[] }[]) {
    const newGroups: SynonymGroup[] = groups.map(g => ({
      id: crypto.randomUUID(), label: g.label, terms: g.terms, bidirectional: true,
    }));
    setSynonymGroups(prev => {
      const existingTermSets = prev.map(g => g.terms.sort().join(","));
      return [...prev, ...newGroups.filter(g => !existingTermSets.includes(g.terms.sort().join(",")))];
    });
    showStatus("success", `Added ${newGroups.length} synonym groups.`);
  }

  function acceptSuggestedStopwords(words: string[]) {
    setStopwords(prev => {
      const existing = prev.find(l => l.id === activeStopList);
      const currentWords = new Set(existing?.words ?? []);
      const newWords = words.filter(w => !currentWords.has(w));
      if (existing) return prev.map(l => l.id === activeStopList ? { ...l, words: [...l.words, ...newWords] } : l);
      return [...prev, { id: activeStopList, name: activeStopList, words: newWords }];
    });
    showStatus("success", `Added ${words.length} stopwords.`);
  }

  function addSynonymGroup() {
    if (!newSynonymTerms.trim()) return;
    const terms = newSynonymTerms.split(",").map(t => t.trim()).filter(Boolean);
    const group: SynonymGroup = { id: crypto.randomUUID(), label: newSynonymLabel || terms[0], terms, bidirectional: true };
    setSynonymGroups(prev => [...prev, group]);
    setNewSynonymTerms("");
    setNewSynonymLabel("");
  }

  function removeSynonymGroup(id: string) {
    setSynonymGroups(prev => prev.filter(g => g.id !== id));
  }

  function addStopword() {
    if (!newStopword.trim()) return;
    setStopwords(prev => {
      const existing = prev.find(l => l.id === activeStopList);
      if (existing) return prev.map(l => l.id === activeStopList ? { ...l, words: [...l.words, newStopword.trim()] } : l);
      return [...prev, { id: activeStopList, name: activeStopList, words: [newStopword.trim()] }];
    });
    setNewStopword("");
  }

  function removeStopword(listId: string, word: string) {
    setStopwords(prev => prev.map(l => l.id === listId ? { ...l, words: l.words.filter(w => w !== word) } : l));
  }

  const currentStopList = stopwords.find(l => l.id === activeStopList);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Ontology Management"
        description="Manage synonyms, stopwords, and vocabulary for specific indices"
        breadcrumbs={[{ label: "Intelligence" }, { label: "Ontology Management" }]}
        actions={
          <div className="flex items-center gap-2">
            {status && (
              <span className={cn("text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1",
                status.type === "success" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700")}>
                {status.type === "success" ? <CheckCircle className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                {status.msg}
              </span>
            )}
            {selectedIndex && (
              <>
                <Button variant="outline" size="sm" onClick={suggestWithAI} disabled={suggesting}
                  className="gap-1.5 text-purple-700 border-purple-200 hover:bg-purple-50">
                  <Sparkles className="w-3.5 h-3.5" />
                  {suggesting ? "Analyzing…" : "AI Suggest"}
                </Button>
                <Button variant="outline" size="sm" onClick={saveOntology} disabled={saving}>
                  {saving ? "Saving…" : "Save"}
                </Button>
                <Button size="sm" onClick={applyToIndex} disabled={applying}>
                  {applying ? "Applying…" : "Apply to Index"}
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <div className="w-56 border-r bg-muted/20 flex flex-col shrink-0">
          <div className="p-3 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Index</p>
            <select
              className="w-full text-sm border rounded-md px-2 py-1.5 bg-white"
              value={selectedIndex}
              onChange={e => setSelectedIndex(e.target.value)}
            >
              <option value="">Select index…</option>
              {indices.map(i => <option key={i} value={i}>{i}</option>)}
            </select>
          </div>
          <div className="p-3 space-y-1">
            {(["synonyms", "stopwords"] as const).map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={cn("w-full text-left px-3 py-2 rounded-md text-sm capitalize font-medium transition-colors",
                  tab === t ? "bg-primary text-primary-foreground" : "hover:bg-accent")}>
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* AI Suggestions Panel */}
          {suggestions && (
            <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  <span className="text-sm font-semibold text-purple-800">
                    AI Suggestions
                    {suggestions.domain && <span className="font-normal text-purple-600 ml-1">— {suggestions.domain}</span>}
                  </span>
                  {suggestions.source === "ai" ? (
                    <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full border border-purple-200">Claude</span>
                  ) : (
                    <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full border">Template</span>
                  )}
                </div>
                <button onClick={() => setSuggestions(null)} className="p-1 hover:bg-purple-100 rounded">
                  <X className="w-3.5 h-3.5 text-purple-500" />
                </button>
              </div>

              {suggestions.synonymGroups && suggestions.synonymGroups.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-purple-700">Synonym Groups ({suggestions.synonymGroups.length})</p>
                    <Button size="sm" variant="outline" className="h-6 text-xs px-2 border-purple-300 text-purple-700 hover:bg-purple-100"
                      onClick={() => { acceptSuggestedSynonyms(suggestions.synonymGroups!); setSuggestions(s => s ? { ...s, synonymGroups: [] } : null); }}>
                      Add all
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {suggestions.synonymGroups.map((g, i) => (
                      <div key={i} className="flex items-start justify-between bg-white rounded border border-purple-100 px-2.5 py-1.5 gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-gray-700 truncate">{g.label}</p>
                          <p className="text-xs text-muted-foreground truncate">{g.terms.join(" · ")}</p>
                        </div>
                        <button onClick={() => {
                          acceptSuggestedSynonyms([g]);
                          setSuggestions(s => s ? { ...s, synonymGroups: s.synonymGroups?.filter((_, j) => j !== i) } : null);
                        }} className="text-xs text-purple-600 hover:text-purple-800 shrink-0 font-medium">+ Add</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {suggestions.stopwords && suggestions.stopwords.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-purple-700">Stopwords ({suggestions.stopwords.length})</p>
                    <Button size="sm" variant="outline" className="h-6 text-xs px-2 border-purple-300 text-purple-700 hover:bg-purple-100"
                      onClick={() => { acceptSuggestedStopwords(suggestions.stopwords!); setSuggestions(s => s ? { ...s, stopwords: [] } : null); }}>
                      Add all
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.stopwords.map((w, i) => (
                      <span key={i} className="inline-flex items-center gap-1 bg-white border border-purple-100 text-xs px-2 py-0.5 rounded-full">
                        {w}
                        <button onClick={() => {
                          acceptSuggestedStopwords([w]);
                          setSuggestions(s => s ? { ...s, stopwords: s.stopwords?.filter((_, j) => j !== i) } : null);
                        }} className="text-purple-500 hover:text-purple-700 font-bold">+</button>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {!selectedIndex ? (
            <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
              <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="font-medium">Select an index to manage its ontology</p>
            </div>
          ) : loading ? (
            <div className="bg-white rounded-lg border p-10 text-center text-muted-foreground">
              <div className="w-6 h-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm">Loading…</p>
            </div>
          ) : tab === "synonyms" ? (
            <div className="space-y-4">
              {/* Add synonym */}
              <div className="bg-white rounded-lg border p-4 space-y-3">
                <h3 className="text-sm font-semibold">Add Synonym Group</h3>
                <div className="flex gap-2">
                  <Input
                    value={newSynonymLabel}
                    onChange={e => setNewSynonymLabel(e.target.value)}
                    placeholder="Group label (optional)"
                    className="w-40"
                  />
                  <Input
                    value={newSynonymTerms}
                    onChange={e => setNewSynonymTerms(e.target.value)}
                    placeholder="doctor, physician, clinician  (comma-separated)"
                    className="flex-1"
                    onKeyDown={e => e.key === "Enter" && addSynonymGroup()}
                  />
                  <Button size="sm" onClick={addSynonymGroup}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Terms are treated as bidirectional synonyms (Solr format).</p>
              </div>

              {/* Synonym groups list */}
              <div className="bg-white rounded-lg border divide-y">
                {synonymGroups.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">No synonym groups yet.</p>
                ) : synonymGroups.map((g) => (
                  <div key={g.id} className="flex items-center justify-between px-4 py-3">
                    <div>
                      <span className="text-xs font-medium text-muted-foreground mr-2">{g.label}</span>
                      <span className="text-sm">{g.terms.join(" ↔ ")}</span>
                    </div>
                    <button onClick={() => removeSynonymGroup(g.id)} className="p-1 hover:bg-destructive/10 rounded">
                      <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Stopword list selector */}
              <div className="bg-white rounded-lg border p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-semibold flex-1">Stopword List</h3>
                  <Input value={activeStopList} onChange={e => setActiveStopList(e.target.value)}
                    placeholder="List name…" className="w-40 text-sm" />
                </div>
                <div className="flex gap-2">
                  <Input
                    value={newStopword}
                    onChange={e => setNewStopword(e.target.value)}
                    placeholder="Enter word to suppress…"
                    className="flex-1"
                    onKeyDown={e => e.key === "Enter" && addStopword()}
                  />
                  <Button size="sm" onClick={addStopword}>
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add
                  </Button>
                </div>
              </div>

              {/* Stopword list */}
              <div className="bg-white rounded-lg border p-4">
                {!currentStopList || currentStopList.words.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">No stopwords in &ldquo;{activeStopList}&rdquo;.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {currentStopList.words.map(w => (
                      <span key={w} className="inline-flex items-center gap-1 bg-muted px-2.5 py-1 rounded-full text-xs font-medium">
                        {w}
                        <button onClick={() => removeStopword(activeStopList, w)} className="hover:text-destructive">×</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* All lists summary */}
              {stopwords.filter(l => l.id !== activeStopList).length > 0 && (
                <div className="bg-muted/30 rounded-lg border divide-y text-sm">
                  {stopwords.filter(l => l.id !== activeStopList).map(l => (
                    <div key={l.id} className="flex items-center justify-between px-4 py-2">
                      <button className="flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
                        onClick={() => setActiveStopList(l.id)}>
                        <ChevronRight className="w-3 h-3" /> {l.name}
                      </button>
                      <span className="text-xs text-muted-foreground">{l.words.length} words</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
