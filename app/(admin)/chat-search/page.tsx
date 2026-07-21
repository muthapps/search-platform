"use client";

import { useState, useRef, useEffect } from "react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MessageSquare,
  Send,
  User,
  Bot,
  Sparkles,
  Info,
  Search,
  Zap,
  Layers,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ExternalLink,
} from "lucide-react";

type SearchMode = "KW" | "SE" | "HY" | "RR";

interface Source {
  title: string;
  domain: string;
  snippet: string;
  url?: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  followUps?: string[];
  mode?: SearchMode;
  took?: number;
  timestamp: Date;
}

const MODE_CONFIG: Record<SearchMode, { label: string; icon: React.ReactNode; desc: string }> = {
  KW: { label: "Keyword", icon: <Search className="h-3 w-3" />, desc: "BM25 keyword search" },
  SE: { label: "Semantic", icon: <Sparkles className="h-3 w-3" />, desc: "Vector/embedding search" },
  HY: { label: "Hybrid", icon: <Layers className="h-3 w-3" />, desc: "Keyword + semantic combined" },
  RR: { label: "Rerank", icon: <TrendingUp className="h-3 w-3" />, desc: "Hybrid with reranking" },
};

const STARTER_PROMPTS = [
  "What Medicaid plans does Fidelis Care offer in New York?",
  "How do I find an in-network doctor for my Essential Plan?",
  "What behavioral health services are available through HARP?",
];

const INDICES = ["fidelis-knowledge-base", "member-guides", "provider-directory", "policy-docs"];

function TypingIndicator() {
  return (
    <div className="flex items-end gap-2">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-600">
        <Bot className="h-4 w-4" />
      </div>
      <div className="rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-1">
          <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:0ms]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:150ms]" />
          <span className="h-2 w-2 animate-bounce rounded-full bg-gray-400 [animation-delay:300ms]" />
        </div>
      </div>
    </div>
  );
}

function SourceCard({ source }: { source: Source }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium text-gray-800 leading-tight">{source.title}</span>
        {source.url && (
          <a href={source.url} target="_blank" rel="noreferrer" className="shrink-0 text-gray-400 hover:text-gray-600">
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>
      <span className="text-xs text-violet-600 font-medium">{source.domain}</span>
      <p className="text-gray-500 text-xs leading-relaxed line-clamp-2">{source.snippet}</p>
    </div>
  );
}

function AssistantMessage({ message }: { message: Message }) {
  return (
    <div className="flex items-start gap-2">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-600">
        <Bot className="h-4 w-4" />
      </div>
      <div className="flex max-w-[75%] flex-col gap-3">
        <div className="rounded-2xl rounded-tl-sm border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{message.content}</p>

          {message.mode && message.took !== undefined && (
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 border border-violet-200">
                {MODE_CONFIG[message.mode].icon}
                {MODE_CONFIG[message.mode].label}
              </span>
              <span className="text-xs text-gray-400">{message.took}ms</span>
            </div>
          )}
        </div>

        {message.sources && message.sources.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Sources</span>
            <div className="grid grid-cols-1 gap-2">
              {message.sources.slice(0, 3).map((source, i) => (
                <SourceCard key={i} source={source} />
              ))}
            </div>
          </div>
        )}

        {message.followUps && message.followUps.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Follow-up questions</span>
            <div className="flex flex-wrap gap-2">
              {message.followUps.map((q, i) => (
                <button
                  key={i}
                  className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs text-violet-700 hover:bg-violet-100 transition-colors text-left"
                  onClick={() => {
                    // Dispatch custom event so parent can pick it up
                    window.dispatchEvent(new CustomEvent("chat-followup", { detail: q }));
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function UserMessage({ message }: { message: Message }) {
  return (
    <div className="flex items-end justify-end gap-2">
      <div className="max-w-[65%] rounded-2xl rounded-br-sm bg-blue-600 px-4 py-3 shadow-sm">
        <p className="text-sm text-white leading-relaxed">{message.content}</p>
      </div>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600">
        <User className="h-4 w-4" />
      </div>
    </div>
  );
}

function HowItWorksPanel() {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-violet-500" />
          How it works
        </div>
        {open ? <ChevronUp className="h-4 w-4 text-gray-400" /> : <ChevronDown className="h-4 w-4 text-gray-400" />}
      </button>
      {open && (
        <div className="border-t border-gray-100 px-4 py-4">
          <div className="flex flex-col gap-3">
            {[
              { icon: <MessageSquare className="h-4 w-4" />, label: "Raw Query", desc: "Your natural language question" },
              { icon: <Sparkles className="h-4 w-4" />, label: "Claude Intent Extraction", desc: "Understands intent, entities, and context" },
              { icon: <Search className="h-4 w-4" />, label: "ES Search", desc: "Runs selected mode against your index" },
              { icon: <Zap className="h-4 w-4" />, label: "Claude Synthesis", desc: "Reads top results and composes an answer" },
              { icon: <TrendingUp className="h-4 w-4" />, label: "Cited Answer", desc: "Response with source attribution" },
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600 text-xs font-bold">
                  {i + 1}
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                    {step.icon}
                    {step.label}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500 font-mono">
            Query → Intent → ES ({"{"}mode{"}"}) → Synthesis → Answer
          </div>
        </div>
      )}
    </div>
  );
}

export default function ChatSearchPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<SearchMode>("HY");
  const [index, setIndex] = useState(INDICES[0]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    const handler = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      setInput(text);
      inputRef.current?.focus();
    };
    window.addEventListener("chat-followup", handler);
    return () => window.removeEventListener("chat-followup", handler);
  }, []);

  const historyForApi = messages.slice(-6).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
          index,
          mode,
        }),
      });

      const data = await res.json();

      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.answer ?? "Sorry, I couldn't find an answer.",
        sources: data.sources ?? [],
        followUps: data.followUps ?? [],
        mode: data.mode ?? mode,
        took: data.took,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Something went wrong. Please try again.",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  }

  function resetChat() {
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  }

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-6 pt-6 pb-4 flex items-start justify-between gap-4">
        <PageHeader
          title="AI Chat Search"
          description="Ask questions in natural language — Claude understands your intent and searches your knowledge base"
        />
        <div className="shrink-0 w-72">
          <HowItWorksPanel />
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-6 pb-4">
        {isEmpty ? (
          <div className="flex h-full flex-col items-center justify-center gap-8">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-violet-600">
                <Sparkles className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gray-800">Start a conversation</h2>
                <p className="text-sm text-gray-400 mt-1 max-w-sm">
                  Choose a starter prompt or type your own question below
                </p>
              </div>
            </div>
            <div className="grid gap-3 w-full max-w-lg">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  className="rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-left text-sm text-gray-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800 transition-colors shadow-sm"
                >
                  <div className="flex items-start gap-2">
                    <MessageSquare className="h-4 w-4 shrink-0 mt-0.5 text-violet-400" />
                    {prompt}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl flex flex-col gap-6 pt-2">
            {messages.map((msg) =>
              msg.role === "user" ? (
                <UserMessage key={msg.id} message={msg} />
              ) : (
                <AssistantMessage key={msg.id} message={msg} />
              )
            )}
            {loading && <TypingIndicator />}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Input bar */}
      <div className="shrink-0 border-t border-gray-200 bg-white px-6 py-4">
        <div className="mx-auto max-w-3xl flex flex-col gap-3">
          {/* Mode + Index selectors */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1">
              {(Object.keys(MODE_CONFIG) as SearchMode[]).map((m) => (
                <button
                  key={m}
                  title={MODE_CONFIG[m].desc}
                  onClick={() => setMode(m)}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    mode === m
                      ? "bg-white text-violet-700 shadow-sm border border-violet-200"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  {MODE_CONFIG[m].icon}
                  {m}
                </button>
              ))}
            </div>

            <select
              value={index}
              onChange={(e) => setIndex(e.target.value)}
              className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs text-gray-600 focus:outline-none focus:ring-2 focus:ring-violet-300"
            >
              {INDICES.map((idx) => (
                <option key={idx} value={idx}>
                  {idx}
                </option>
              ))}
            </select>

            {!isEmpty && (
              <button
                onClick={resetChat}
                title="Start new conversation"
                className="ml-auto flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                New chat
              </button>
            )}
          </div>

          {/* Input row */}
          <div className="flex items-center gap-2">
            <Input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about your knowledge base..."
              disabled={loading}
              className="flex-1 rounded-xl border-gray-300 bg-gray-50 py-3 text-sm placeholder:text-gray-400 focus:bg-white focus:border-violet-400 focus:ring-violet-300"
            />
            <Button
              onClick={() => sendMessage(input)}
              disabled={!input.trim() || loading}
              className="h-10 w-10 rounded-xl bg-violet-600 p-0 hover:bg-violet-700 disabled:opacity-40 shrink-0"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
