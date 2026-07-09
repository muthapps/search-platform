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
} from "lucide-react";
import { cn } from "@/lib/utils";

const navGroups = [
  {
    label: "Search",
    items: [
      { href: "/providers", label: "Provider Search", icon: Search },
      { href: "/experience", label: "Experience Builder", icon: Layout },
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
    ],
  },
  {
    label: "Analytics",
    items: [
      { href: "/analytics", label: "Search Analytics", icon: BarChart3 },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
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
