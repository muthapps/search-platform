"use client";

import { useState, useEffect } from "react";
import { Database, ChevronDown, RefreshCw, AlertCircle } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";

export interface IndexInfo {
  name: string;
  docCount: number;
  sizeBytes: number;
  status: string;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}b`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}kb`;
  return `${(bytes / 1024 / 1024).toFixed(1)}mb`;
}

const STATUS_COLOR: Record<string, string> = {
  green:  "bg-green-500",
  yellow: "bg-yellow-500",
  red:    "bg-red-500",
};

interface Props {
  value: string;
  onChange: (index: string) => void;
  className?: string;
  placeholder?: string;
}

export function IndexPicker({ value, onChange, className, placeholder = "Select index…" }: Props) {
  const [indices, setIndices] = useState<IndexInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/indices");
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to load indices");
      }
      setIndices(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load indices");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const selected = indices.find((i) => i.name === value);

  return (
    <div className={cn("relative", className)}>
      <button
        onClick={() => { setOpen(!open); if (!open) load(); }}
        className="flex items-center gap-2 h-9 px-3 rounded-md border border-input bg-background text-sm hover:bg-accent transition-colors min-w-[220px] max-w-xs"
      >
        <Database className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        <span className="flex-1 text-left truncate">
          {selected ? (
            <span className="flex items-center gap-2">
              <span
                className={cn("w-1.5 h-1.5 rounded-full shrink-0", STATUS_COLOR[selected.status] ?? "bg-gray-400")}
              />
              {selected.name}
              <span className="text-xs text-muted-foreground">({formatNumber(selected.docCount)})</span>
            </span>
          ) : (
            <span className="text-muted-foreground">{value || placeholder}</span>
          )}
        </span>
        {loading
          ? <RefreshCw className="w-3.5 h-3.5 text-muted-foreground animate-spin shrink-0" />
          : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
        }
      </button>

      {open && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute top-full mt-1 left-0 z-20 bg-white border rounded-lg shadow-lg w-80 overflow-hidden">
            <div className="px-3 py-2 border-b flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                {indices.length} {indices.length === 1 ? "index" : "indices"}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); load(); }}
                className="text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              </button>
            </div>

            {error && (
              <div className="px-3 py-2 flex items-center gap-2 text-xs text-destructive bg-destructive/10">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {error.includes("connect") ? "Not connected to Elasticsearch" : error}
              </div>
            )}

            {indices.length === 0 && !loading && !error && (
              <div className="px-3 py-4 text-xs text-muted-foreground text-center">
                No indices found. Connect to Elasticsearch first.
              </div>
            )}

            <div className="max-h-64 overflow-y-auto">
              {indices.map((idx) => (
                <button
                  key={idx.name}
                  onClick={() => { onChange(idx.name); setOpen(false); }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2.5 text-sm hover:bg-muted/50 transition-colors text-left",
                    value === idx.name && "bg-primary/5 text-primary"
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn("w-2 h-2 rounded-full shrink-0", STATUS_COLOR[idx.status] ?? "bg-gray-400")}
                    />
                    <span className="font-mono truncate">{idx.name}</span>
                  </div>
                  <div className="text-xs text-muted-foreground shrink-0 ml-3 text-right">
                    <div>{formatNumber(idx.docCount)} docs</div>
                    <div>{formatSize(idx.sizeBytes)}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
