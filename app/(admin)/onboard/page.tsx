"use client";

import { useState, useCallback } from "react";
import { Upload, FileText, CheckCircle2, AlertCircle, Loader2, Database } from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { FieldDefinition } from "@/types";

const TYPE_COLORS: Record<string, string> = {
  text: "bg-blue-50 text-blue-700",
  keyword: "bg-purple-50 text-purple-700",
  semantic_text: "bg-indigo-50 text-indigo-700",
  date: "bg-orange-50 text-orange-700",
  integer: "bg-green-50 text-green-700",
  float: "bg-green-50 text-green-700",
  boolean: "bg-yellow-50 text-yellow-700",
  geo_point: "bg-red-50 text-red-700",
};

type Step = "upload" | "preview" | "index" | "done";

export default function OnboardPage() {
  const [step, setStep] = useState<Step>("upload");
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [indexName, setIndexName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    detectedFields: FieldDefinition[];
    preview: Record<string, unknown>[];
    totalRecords: number;
  } | null>(null);
  const [indexResult, setIndexResult] = useState<{ indexed: number; indexName: string } | null>(null);

  const handleFile = useCallback(async (f: File) => {
    setFile(f);
    setError(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/onboard", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setPreview(data);
      setIndexName(f.name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9_-]/gi, "-").toLowerCase());
      setStep("preview");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleIndex() {
    if (!file || !indexName) return;
    setLoading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("indexName", indexName);
      const res = await fetch("/api/onboard", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setIndexResult({ indexed: data.indexed, indexName: data.indexName });
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Indexing failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Data Onboarding"
        description="Upload files, auto-detect schema, and index data into Elasticsearch"
        breadcrumbs={[{ label: "Administration" }, { label: "Data Onboarding" }]}
      />

      <div className="flex-1 overflow-y-auto p-6">
        {/* Progress steps */}
        <div className="flex items-center gap-2 mb-8 max-w-2xl">
          {(["upload", "preview", "index", "done"] as Step[]).map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              {i > 0 && <div className={cn("h-px flex-1 w-8", step === "upload" && i > 0 ? "bg-border" : "bg-primary/30")} />}
              <div className={cn(
                "flex items-center gap-1.5 text-sm font-medium px-3 py-1 rounded-full border transition-colors",
                step === s
                  ? "bg-primary text-primary-foreground border-primary"
                  : ["preview", "index", "done"].indexOf(s) <= ["preview", "index", "done"].indexOf(step)
                  ? "text-green-700 bg-green-50 border-green-200"
                  : "text-muted-foreground border-border"
              )}>
                {s === "done" ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <span className="text-xs">{i + 1}</span>
                )}
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </div>
            </div>
          ))}
        </div>

        {/* Step: Upload */}
        {step === "upload" && (
          <div className="max-w-2xl">
            <div
              className={cn(
                "border-2 border-dashed rounded-xl p-12 text-center transition-colors cursor-pointer",
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
              )}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files[0];
                if (f) handleFile(f);
              }}
              onClick={() => document.getElementById("file-input")?.click()}
            >
              <input
                id="file-input"
                type="file"
                className="hidden"
                accept=".json,.csv,.tsv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
              {loading ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="w-10 h-10 animate-spin text-primary" />
                  <p className="text-muted-foreground">Analyzing file…</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
                    <Upload className="w-8 h-8 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-medium text-gray-900">Drop a file here or click to browse</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Supports JSON, CSV, and TSV
                    </p>
                  </div>
                </div>
              )}
            </div>
            {error && (
              <div className="mt-4 flex items-center gap-2 text-destructive text-sm bg-destructive/10 px-4 py-3 rounded-lg">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}
          </div>
        )}

        {/* Step: Preview */}
        {step === "preview" && preview && (
          <div className="max-w-4xl space-y-6">
            <div className="bg-white rounded-lg border p-5">
              <div className="flex items-center gap-3 mb-4">
                <FileText className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="font-medium">{file?.name}</p>
                  <p className="text-sm text-muted-foreground">{preview.totalRecords} records detected</p>
                </div>
              </div>

              <h3 className="text-sm font-semibold mb-3">Detected Schema</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="text-left py-2 pr-4 font-medium">Field</th>
                      <th className="text-left py-2 pr-4 font-medium">Type</th>
                      <th className="text-left py-2 pr-4 font-medium">Label</th>
                      <th className="text-center py-2 pr-4 font-medium">Search</th>
                      <th className="text-center py-2 font-medium">Filter</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.detectedFields.map((f) => (
                      <tr key={f.name} className="border-b last:border-0">
                        <td className="py-2 pr-4 font-mono text-xs">{f.name}</td>
                        <td className="py-2 pr-4">
                          <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", TYPE_COLORS[f.type] || "bg-gray-50 text-gray-700")}>
                            {f.type}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-muted-foreground">{f.label}</td>
                        <td className="py-2 pr-4 text-center">{f.searchable ? "✓" : "—"}</td>
                        <td className="py-2 text-center">{f.filterable ? "✓" : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-lg border p-5 space-y-3">
              <h3 className="text-sm font-semibold">Index Configuration</h3>
              <div className="flex items-center gap-3 max-w-sm">
                <div className="flex-1 space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Target Index Name</label>
                  <Input
                    value={indexName}
                    onChange={(e) => setIndexName(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"))}
                    placeholder="my-index"
                    className="font-mono"
                  />
                </div>
              </div>
              {error && (
                <div className="flex items-center gap-2 text-destructive text-sm">
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </div>
              )}
              <div className="flex gap-2 pt-1">
                <Button onClick={handleIndex} disabled={loading || !indexName}>
                  {loading ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Indexing…</>
                  ) : (
                    <><Database className="w-4 h-4 mr-2" />Index {preview.totalRecords} records</>
                  )}
                </Button>
                <Button variant="outline" onClick={() => setStep("upload")}>
                  Back
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step: Done */}
        {step === "done" && indexResult && (
          <div className="max-w-md">
            <div className="bg-white rounded-xl border p-8 text-center">
              <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7 text-green-600" />
              </div>
              <h2 className="text-lg font-semibold mb-2">Data Indexed Successfully</h2>
              <p className="text-muted-foreground text-sm mb-4">
                <span className="font-medium text-foreground">{indexResult.indexed}</span> records indexed into{" "}
                <span className="font-mono text-sm bg-muted px-1.5 py-0.5 rounded">{indexResult.indexName}</span>
              </p>
              <div className="flex gap-2 justify-center">
                <Button
                  onClick={() => {
                    setStep("upload");
                    setFile(null);
                    setPreview(null);
                    setIndexResult(null);
                    setError(null);
                  }}
                >
                  Upload Another File
                </Button>
                <Button variant="outline" onClick={() => window.location.href = "/schema"}>
                  Configure Schema
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
