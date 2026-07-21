"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Search,
  Settings,
  Database,
  BarChart3,
  Upload,
  Zap,
  Activity,
  ChevronRight,
  Plug,
  Globe,
  BrainCircuit,
  BookOpen,
  FlaskConical,
  Workflow,
  UserCircle,
  Layout,
  Cpu,
  Tags,
  Lightbulb,
  Navigation,
  TestTube2,
  ScrollText,
  Layers,
  Video,
  GitBranch,
  MessageSquare,
  Wand2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchModeProvider, useSearchMode } from "@/lib/search-mode-context";

const navGroups = [
  {
    label: "Search",
    items: [
      { href: "/providers", label: "Provider Search", icon: Search },
      { href: "/experience", label: "Experience Builder", icon: Layout },
      { href: "/semantic-auto", label: "Semantic Setup", icon: Wand2 },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/embeddings", label: "Embedding Framework", icon: BrainCircuit },
      { href: "/ontology", label: "Ontology Management", icon: BookOpen },
      { href: "/query-lab", label: "Query Lab", icon: FlaskConical },
    ],
  },
  {
    label: "Pipeline",
    items: [
      { href: "/pipeline", label: "Pipeline Studio", icon: Workflow },
      { href: "/personalization", label: "Personalization & LTR", icon: UserCircle },
    ],
  },
  {
    label: "Administration",
    items: [
      { href: "/connections", label: "Connections", icon: Plug },
      { href: "/schema", label: "Schema Manager", icon: Database },
      { href: "/relevance", label: "Relevance Tuning", icon: Zap },
      { href: "/onboard", label: "Data Onboarding", icon: Upload },
      { href: "/crawler", label: "Web Crawler", icon: Globe },
    ],
  },
  {
    label: "ML Intelligence",
    items: [
      { href: "/ml-hub", label: "ML Model Hub", icon: Cpu },
      { href: "/annotation", label: "NER & Annotation", icon: Tags },
      { href: "/query-intelligence", label: "Query Intelligence", icon: Lightbulb },
      { href: "/dynamic-nav", label: "Dynamic Navigation", icon: Navigation },
      { href: "/experiments", label: "A/B Experiments", icon: TestTube2 },
      { href: "/rules-engine", label: "Rules Engine", icon: ScrollText },
      { href: "/search-lab", label: "Search Lab", icon: Layers },
      { href: "/media-search", label: "Media Search", icon: Video },
      { href: "/pipeline-influence", label: "Pipeline Influence", icon: GitBranch },
      { href: "/chat-search", label: "AI Chat Search", icon: MessageSquare },
      { href: "/explain", label: "Explainability", icon: BookOpen },
    ],
  },
  {
    label: "Analytics",
    items: [
      { href: "/analytics", label: "Search Analytics", icon: BarChart3 },
    ],
  },
];

const modes = [
  { key: "keyword" as const, short: "KW", label: "Keyword BM25", description: "Exact term matching with TF-IDF scoring" },
  { key: "semantic" as const, short: "SE", label: "ELSER Semantic", description: "Concept-level understanding via sparse embeddings" },
  { key: "hybrid" as const, short: "HY", label: "Hybrid RRF", description: "Reciprocal rank fusion combining keyword + semantic" },
  { key: "reranked" as const, short: "RR", label: "Reranked", description: "Cross-encoder reranking for precision" },
];

const modeActiveClass: Record<string, string> = {
  keyword: "bg-gray-500 text-white",
  semantic: "bg-blue-500 text-white",
  hybrid: "bg-purple-500 text-white",
  reranked: "bg-green-500 text-white",
};

function ExperienceModeSelector() {
  const { mode, setMode } = useSearchMode();

  return (
    <div className="px-3 pb-3">
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-1.5">
        Experience Mode
      </p>
      <div className="flex gap-1 flex-wrap px-2">
        {modes.map((m) => (
          <button
            key={m.key}
            onClick={() => setMode(m.key)}
            title={m.description}
            className={cn(
              "px-2 py-0.5 rounded-full text-xs font-medium transition-colors border",
              mode === m.key
                ? modeActiveClass[m.key]
                : "bg-background text-muted-foreground border-border hover:border-foreground/30"
            )}
          >
            {m.short}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground px-2 mt-1.5 leading-tight">
        {modes.find((m) => m.key === mode)?.description}
      </p>
    </div>
  );
}

function SidebarContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <aside className="w-60 border-r bg-muted/20 flex flex-col">
        {/* Logo */}
        <div className="h-14 flex items-center px-4 border-b gap-2">
          <div className="w-7 h-7 rounded-md bg-primary flex items-center justify-center">
            <Activity className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-semibold text-sm tracking-tight">Search Platform</span>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-1.5">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    pathname === item.href ||
                    pathname.startsWith(item.href + "/");
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm transition-colors",
                          active
                            ? "bg-primary text-primary-foreground"
                            : "text-foreground hover:bg-accent"
                        )}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Experience Mode Selector */}
        <div className="border-t pt-3">
          <ExperienceModeSelector />
        </div>

        {/* Footer */}
        <div className="p-3 border-t">
          <Link
            href="/schema"
            className="flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-muted-foreground hover:bg-accent transition-colors"
          >
            <Settings className="w-4 h-4" />
            Settings
          </Link>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {children}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <SearchModeProvider>
      <SidebarContent>{children}</SidebarContent>
    </SearchModeProvider>
  );
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
}: {
  title: string;
  description?: string;
  breadcrumbs?: { label: string; href?: string }[];
  actions?: React.ReactNode;
}) {
  return (
    <div className="border-b px-6 py-4 bg-background">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav className="flex items-center gap-1 text-xs text-muted-foreground mb-1">
          {breadcrumbs.map((b, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="w-3 h-3" />}
              {b.href ? (
                <Link href={b.href} className="hover:text-foreground">
                  {b.label}
                </Link>
              ) : (
                <span>{b.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{title}</h1>
          {description && (
            <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
          )}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
