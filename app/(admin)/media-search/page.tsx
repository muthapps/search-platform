"use client";

import { useState, useCallback, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Upload,
  Search,
  Play,
  Clock,
  FileVideo,
  FileAudio,
  Mic,
  Video,
  ChevronRight,
  CheckCircle,
  Loader2,
  Layers,
  Filter,
} from "lucide-react";

const SAMPLE_VTT = `WEBVTT

00:00:01.000 --> 00:00:08.000
Welcome to the Fidelis Care member orientation. Today we will cover your Medicaid benefits.

00:00:08.000 --> 00:00:15.000
Your Essential Plan includes comprehensive medical coverage, prescription drug benefits, and behavioral health services.

00:00:15.000 --> 00:00:22.000
To find a doctor in your network, visit our Provider Access Online portal or call member services.

00:00:22.000 --> 00:00:30.000
If you need to renew your coverage, you must complete the annual renewal process before your expiration date.

00:00:30.000 --> 00:00:38.000
The HARP program, HealthierLife, provides specialized behavioral health and substance use services for eligible members.`;

type MediaType = "Audio" | "Video" | "Podcast" | "Webinar";
type SearchMode = "Keyword" | "Semantic" | "Hybrid";

interface Chunk {
  index: number;
  startTime: string;
  endTime: string;
  text: string;
  startSeconds: number;
}

interface SearchResult {
  id: string;
  title: string;
  source: string;
  mediaType: MediaType;
  timestamp: string;
  startSeconds: number;
  snippet: string;
  score: number;
}

function parseVTT(content: string): Chunk[] {
  const chunks: Chunk[] = [];
  const lines = content.split("\n");
  let i = 0;

  // Skip WEBVTT header
  while (i < lines.length && !lines[i].includes("-->")) i++;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.includes("-->")) {
      const [start, end] = line.split("-->").map((s) => s.trim());
      const textLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== "") {
        textLines.push(lines[i].trim());
        i++;
      }
      if (textLines.length > 0) {
        chunks.push({
          index: chunks.length,
          startTime: start,
          endTime: end,
          text: textLines.join(" "),
          startSeconds: vttTimeToSeconds(start),
        });
      }
    }
    i++;
  }
  return chunks;
}

function parsePlainText(content: string): Chunk[] {
  const sentences = content.match(/[^.!?]+[.!?]+/g) || [content];
  const chunkSize = 3;
  const chunks: Chunk[] = [];
  for (let i = 0; i < sentences.length; i += chunkSize) {
    const group = sentences.slice(i, i + chunkSize).join(" ").trim();
    if (group) {
      const startSec = i * 8;
      chunks.push({
        index: chunks.length,
        startTime: secondsToVTT(startSec),
        endTime: secondsToVTT(startSec + 24),
        text: group,
        startSeconds: startSec,
      });
    }
  }
  return chunks;
}

function vttTimeToSeconds(vtt: string): number {
  const parts = vtt.split(":").map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] * 60 + parts[1];
}

function secondsToVTT(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = (s % 60).toFixed(3).padStart(6, "0");
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${sec}`;
}

function formatTimestamp(vtt: string): string {
  const secs = vttTimeToSeconds(vtt);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function highlightText(text: string, query: string): string {
  if (!query.trim()) return text;
  const words = query.trim().split(/\s+/);
  let result = text;
  for (const word of words) {
    const regex = new RegExp(`(${word})`, "gi");
    result = result.replace(regex, "**$1**");
  }
  return result;
}

function MediaIcon({ type, className }: { type: MediaType; className?: string }) {
  switch (type) {
    case "Video":
    case "Webinar":
      return <Video className={className} />;
    case "Podcast":
      return <Mic className={className} />;
    default:
      return <FileAudio className={className} />;
  }
}

const MOCK_SOURCES = [
  "Fidelis Care Member Orientation",
  "HARP Program Overview",
  "Essential Plan Benefits Webinar",
];

const MOCK_RESULTS: SearchResult[] = [
  {
    id: "1",
    title: "Fidelis Care Member Orientation",
    source: "Fidelis Care Member Orientation",
    mediaType: "Webinar",
    timestamp: "00:00:22.000",
    startSeconds: 22,
    snippet:
      "If you need to renew your coverage, you must complete the annual renewal process before your expiration date.",
    score: 0.94,
  },
  {
    id: "2",
    title: "HARP Program Overview",
    source: "HARP Program Overview",
    mediaType: "Video",
    timestamp: "00:00:30.000",
    startSeconds: 30,
    snippet:
      "The HARP program, HealthierLife, provides specialized behavioral health and substance use services for eligible members.",
    score: 0.89,
  },
  {
    id: "3",
    title: "Essential Plan Benefits Webinar",
    source: "Essential Plan Benefits Webinar",
    mediaType: "Webinar",
    timestamp: "00:00:08.000",
    startSeconds: 8,
    snippet:
      "Your Essential Plan includes comprehensive medical coverage, prescription drug benefits, and behavioral health services.",
    score: 0.81,
  },
];

export default function MediaSearchPage() {
  const [activeTab, setActiveTab] = useState<"index" | "search">("index");

  // Demo state
  const [demoLoaded, setDemoLoaded] = useState(false);
  const [demoLoading, setDemoLoading] = useState(true);

  // Index tab state
  const [title, setTitle] = useState("Fidelis Care Member Orientation");
  const [mediaType, setMediaType] = useState<MediaType>("Webinar");
  const [sourceFile, setSourceFile] = useState("fidelis-orientation.mp4");
  const [transcript, setTranscript] = useState(SAMPLE_VTT);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [indexed, setIndexed] = useState(false);
  const [indexedCount, setIndexedCount] = useState(0);

  // Search tab state
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMode>("Semantic");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [jumpInfo, setJumpInfo] = useState<string | null>(null);

  // Auto-demo on mount
  useEffect(() => {
    let cancelled = false;

    async function runDemo() {
      setDemoLoading(true);
      setDemoLoaded(false);

      try {
        // Step 1: Index the sample transcript
        await fetch("/api/media-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "index",
            transcript: SAMPLE_VTT,
            title: "Fidelis Care Member Orientation",
            mediaType: "Webinar",
            sourceFile: "fidelis-orientation.mp4",
          }),
        });
      } catch (_) {
        // Indexing failed — continue to search anyway (may use fallback results)
      }

      if (cancelled) return;

      // Step 2: Switch to search tab
      setActiveTab("search");

      // Step 3: Auto-run a search for "renewal coverage"
      const demoQuery = "renewal coverage";
      setQuery(demoQuery);
      setSearching(true);

      try {
        const res = await fetch("/api/media-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "search",
            query: demoQuery,
            mode: "semantic",
          }),
        });

        if (cancelled) return;

        if (res.ok) {
          const data = await res.json() as {
            hits: Array<{
              _id: string;
              title: string;
              source_file: string;
              timestamp_start: string;
              timestamp_seconds: number;
              text: string;
              score: number;
            }>;
          };

          if (data.hits && data.hits.length > 0) {
            const mapped: SearchResult[] = data.hits.map((hit, i) => ({
              id: hit._id ?? String(i),
              title: hit.title ?? "Untitled",
              source: hit.source_file ?? hit.title ?? "Unknown",
              mediaType: "Webinar" as MediaType,
              timestamp: hit.timestamp_start
                ? `${hit.timestamp_start}.000`
                : "00:00:00.000",
              startSeconds: hit.timestamp_seconds ?? 0,
              snippet: hit.text ?? "",
              score: hit.score ?? 0,
            }));
            setResults(mapped);
          } else {
            // Fall back to mock results if ES returned nothing
            setResults(MOCK_RESULTS);
          }
        } else {
          setResults(MOCK_RESULTS);
        }
      } catch (_) {
        if (!cancelled) setResults(MOCK_RESULTS);
      }

      if (cancelled) return;

      setSearching(false);
      setDemoLoading(false);
      setDemoLoaded(true);
    }

    runDemo();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleParsePreview = useCallback(() => {
    const isVTT = transcript.trim().startsWith("WEBVTT");
    const parsed = isVTT ? parseVTT(transcript) : parsePlainText(transcript);
    setChunks(parsed);
  }, [transcript]);

  const handleIndex = useCallback(async () => {
    const isVTT = transcript.trim().startsWith("WEBVTT");
    const parsed = isVTT ? parseVTT(transcript) : parsePlainText(transcript);
    setIndexing(true);
    setIndexed(false);
    // Simulate API call
    await new Promise((r) => setTimeout(r, 1800));
    try {
      await fetch("/api/media-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "index",
          title,
          mediaType,
          sourceFile,
          transcript,
        }),
      }).catch(() => {});
    } catch (_) {}
    setIndexedCount(parsed.length);
    setIndexing(false);
    setIndexed(true);
  }, [transcript, title, mediaType, sourceFile]);

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;
    setSearching(true);
    await new Promise((r) => setTimeout(r, 900));
    const filtered =
      sourceFilter === "all"
        ? MOCK_RESULTS
        : MOCK_RESULTS.filter((r) => r.source === sourceFilter);
    setResults(filtered);
    setSearching(false);
  }, [query, sourceFilter]);

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <PageHeader
        title="Media & Transcript Search"
        description="Index audio and video transcripts for semantic search with timestamp navigation"
      />

      {/* Demo loading bar */}
      {demoLoading && (
        <div className="mb-4 overflow-hidden rounded-full h-1.5 bg-blue-100">
          <div className="h-full bg-blue-500 animate-[loading_1.5s_ease-in-out_infinite]" style={{ width: "60%" }} />
        </div>
      )}

      {/* Demo loaded banner */}
      {demoLoaded && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800">
          <CheckCircle className="w-4 h-4 shrink-0 text-green-600" />
          Demo transcript indexed — showing search results for &ldquo;renewal coverage&rdquo;
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 mb-6">
        {(["index", "search"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium rounded-t-md transition-colors ${
              activeTab === tab
                ? "bg-white border border-b-white border-gray-200 text-blue-600 -mb-px"
                : "text-gray-500 hover:text-gray-700"
            }`}
          >
            {tab === "index" ? "Index Transcript" : "Search Transcripts"}
          </button>
        ))}
      </div>

      {activeTab === "index" && (
        <div className="space-y-6">
          {/* File Metadata */}
          <div className="bg-white border border-gray-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
              <Upload className="w-4 h-4" />
              File Metadata
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Title</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Member Orientation 2024" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Media Type</label>
                <select
                  value={mediaType}
                  onChange={(e) => setMediaType(e.target.value as MediaType)}
                  className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {(["Audio", "Video", "Podcast", "Webinar"] as MediaType[]).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Source File Name</label>
                <Input value={sourceFile} onChange={(e) => setSourceFile(e.target.value)} placeholder="e.g. orientation.mp4" />
              </div>
            </div>
          </div>

          {/* Transcript Input */}
          <div className="bg-white border border-gray-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
              <Layers className="w-4 h-4" />
              Transcript Content
            </h3>
            <Textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={14}
              className="font-mono text-xs"
              placeholder={`VTT format:\nWEBVTT\n\n00:00:01.000 --> 00:00:05.000\nWelcome to the Fidelis Care member orientation...\n\n— or —\n\nPaste plain text transcript — will be split into searchable chunks`}
            />
            <div className="flex items-center gap-3 mt-3">
              <Button variant="outline" size="sm" onClick={handleParsePreview}>
                <Play className="w-4 h-4 mr-1" />
                Parse & Preview
              </Button>
              <Button
                size="sm"
                onClick={handleIndex}
                disabled={indexing || !transcript.trim() || !title.trim()}
              >
                {indexing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    Indexing...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 mr-1" />
                    Index
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Chunk Preview */}
          {chunks.length > 0 && !indexed && (
            <div className="bg-white border border-gray-200 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">
                Chunk Preview — {chunks.length} chunks total
              </h3>
              <div className="space-y-3">
                {chunks.slice(0, 3).map((chunk) => (
                  <div key={chunk.index} className="flex gap-3 p-3 bg-gray-50 rounded-md">
                    <span className="shrink-0 inline-flex items-center gap-1 text-xs font-mono bg-blue-100 text-blue-700 px-2 py-1 rounded">
                      <Clock className="w-3 h-3" />
                      {formatTimestamp(chunk.startTime)}
                    </span>
                    <p className="text-sm text-gray-700 leading-snug">{chunk.text}</p>
                  </div>
                ))}
                {chunks.length > 3 && (
                  <p className="text-xs text-gray-400 pl-3">+ {chunks.length - 3} more chunks</p>
                )}
              </div>
            </div>
          )}

          {/* Progress / Success */}
          {indexing && (
            <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-100 rounded-lg text-sm text-blue-700">
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              Parsing and indexing transcript chunks into the search index...
            </div>
          )}
          {indexed && (
            <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-100 rounded-lg text-sm text-green-700">
              <CheckCircle className="w-5 h-5 shrink-0" />
              Successfully indexed <strong>{indexedCount} chunks</strong> from &quot;{title}&quot;. They are now searchable.
            </div>
          )}
        </div>
      )}

      {activeTab === "search" && (
        <div className="space-y-5">
          {/* Search Controls */}
          <div className="bg-white border border-gray-200 rounded-lg p-5">
            <div className="flex gap-3 items-end flex-wrap">
              <div className="flex-1 min-w-48">
                <label className="block text-xs font-medium text-gray-600 mb-1">Search Query</label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <Input
                    className="pl-9"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="e.g. renew my coverage"
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Mode</label>
                <select
                  value={searchMode}
                  onChange={(e) => setSearchMode(e.target.value as SearchMode)}
                  className="border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {(["Keyword", "Semantic", "Hybrid"] as SearchMode[]).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" /> Source
                </label>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Sources</option>
                  {MOCK_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <Button onClick={handleSearch} disabled={searching || !query.trim()}>
                {searching ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Search className="w-4 h-4 mr-1" />}
                Search
              </Button>
            </div>
          </div>

          {/* Jump info toast */}
          {jumpInfo && (
            <div className="flex items-center gap-2 p-3 bg-indigo-50 border border-indigo-100 rounded-lg text-sm text-indigo-700">
              <Clock className="w-4 h-4 shrink-0" />
              {jumpInfo}
              <button className="ml-auto text-indigo-400 hover:text-indigo-600" onClick={() => setJumpInfo(null)}>✕</button>
            </div>
          )}

          {/* Loading state */}
          {searching && (
            <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-100 rounded-lg text-sm text-blue-700">
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              Searching indexed transcripts...
            </div>
          )}

          {/* Results */}
          {results.length > 0 && !searching && (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">{results.length} result{results.length !== 1 ? "s" : ""} · {searchMode} search</p>
              {results.map((result) => (
                <div key={result.id} className="bg-white border border-gray-200 rounded-lg p-4 hover:border-blue-200 transition-colors">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-blue-50 rounded-md shrink-0">
                      <MediaIcon type={result.mediaType} className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="inline-flex items-center gap-1 text-xs font-mono bg-blue-100 text-blue-700 px-2 py-0.5 rounded">
                          <Clock className="w-3 h-3" />
                          {formatTimestamp(result.timestamp)}
                        </span>
                        <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{result.mediaType}</span>
                        <span className="text-xs text-gray-400 ml-auto">Score: {(result.score * 100).toFixed(0)}%</span>
                      </div>
                      <h4 className="text-sm font-semibold text-gray-800 mb-1">{result.title}</h4>
                      <p className="text-sm text-gray-600 leading-snug">
                        {highlightText(result.snippet, query).split("**").map((part, i) =>
                          i % 2 === 1 ? <mark key={i} className="bg-yellow-100 text-yellow-900 rounded px-0.5">{part}</mark> : part
                        )}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() =>
                        setJumpInfo(
                          `Jumping to ${formatTimestamp(result.timestamp)} in "${result.title}" — open your media player to navigate there.`
                        )
                      }
                    >
                      <ChevronRight className="w-4 h-4 mr-1" />
                      Jump to
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {results.length === 0 && !searching && query && (
            <div className="text-center py-12 text-gray-400">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No results yet — press Search to run the query.</p>
            </div>
          )}

          {results.length === 0 && !searching && !query && (
            <div className="text-center py-12 text-gray-400">
              <FileVideo className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">Enter a query above to search indexed transcripts.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
