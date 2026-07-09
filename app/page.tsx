import Link from "next/link";
import { Search, Database, Upload, Zap, BarChart3, ArrowRight, Activity } from "lucide-react";

const features = [
  {
    icon: Search,
    title: "Provider Search",
    description: "Find healthcare providers by specialty, location, insurance, and more.",
    href: "/providers",
    color: "bg-blue-50 text-blue-600",
  },
  {
    icon: Database,
    title: "Schema Manager",
    description: "Define and manage index schemas, field types, and mappings visually.",
    href: "/schema",
    color: "bg-purple-50 text-purple-600",
  },
  {
    icon: Upload,
    title: "Data Onboarding",
    description: "Upload files, auto-detect schema, and index data in minutes.",
    href: "/onboard",
    color: "bg-green-50 text-green-600",
  },
  {
    icon: Zap,
    title: "Relevance Tuning",
    description: "Configure field boosts, pinned results, and business rules.",
    href: "/relevance",
    color: "bg-orange-50 text-orange-600",
  },
  {
    icon: BarChart3,
    title: "Search Analytics",
    description: "Monitor queries, zero results, and search performance.",
    href: "/analytics",
    color: "bg-pink-50 text-pink-600",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-primary flex items-center justify-center">
              <Activity className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold">Search Platform</span>
          </div>
          <Link
            href="/providers"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            Go to Provider Search →
          </Link>
        </div>
      </header>

      {/* Hero */}
      <main className="max-w-6xl mx-auto px-6 py-16">
        <div className="text-center mb-14">
          <div className="inline-flex items-center gap-2 bg-blue-50 text-blue-700 text-xs font-medium px-3 py-1 rounded-full mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            Powered by Elasticsearch
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-gray-900 mb-4">
            Domain-Specific Search Platform
          </h1>
          <p className="text-lg text-gray-500 max-w-2xl mx-auto">
            Configure, deploy, and tune search experiences without writing Elasticsearch DSL.
            Start with Healthcare Provider Search — extend to any domain.
          </p>
          <div className="flex items-center justify-center gap-3 mt-8">
            <Link
              href="/providers"
              className="inline-flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              Try Provider Search
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/schema"
              className="inline-flex items-center gap-2 border bg-white text-gray-700 px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
            >
              Open Admin Console
            </Link>
          </div>
        </div>

        {/* Feature Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <Link
                key={f.href}
                href={f.href}
                className="group bg-white rounded-xl border p-6 hover:shadow-md transition-all hover:border-primary/30"
              >
                <div className={`w-10 h-10 rounded-lg ${f.color} flex items-center justify-center mb-4`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-gray-900 mb-1">{f.title}</h3>
                <p className="text-sm text-gray-500 leading-relaxed">{f.description}</p>
                <div className="mt-4 flex items-center gap-1 text-xs text-primary font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                  Open <ArrowRight className="w-3 h-3" />
                </div>
              </Link>
            );
          })}
        </div>

        {/* Phase roadmap */}
        <div className="mt-14 bg-white rounded-xl border p-6">
          <h2 className="text-sm font-semibold text-gray-900 mb-4">Build Roadmap</h2>
          <div className="grid grid-cols-3 gap-4">
            {[
              {
                phase: "Phase 1 — MVP",
                status: "In Progress",
                color: "bg-blue-50 border-blue-200",
                statusColor: "bg-blue-100 text-blue-700",
                items: ["Provider Search UI", "Schema Manager", "Data Onboarding", "Relevance Tuning", "Query Logs"],
              },
              {
                phase: "Phase 2 — Intelligence",
                status: "Planned",
                color: "bg-gray-50 border-gray-200",
                statusColor: "bg-gray-100 text-gray-600",
                items: ["Hybrid Search", "Pipeline Studio", "Business Rules", "Analytics Dashboard", "Multi-domain"],
              },
              {
                phase: "Phase 3 — Agentic",
                status: "Future",
                color: "bg-gray-50 border-gray-200",
                statusColor: "bg-gray-100 text-gray-500",
                items: ["Agent Skills", "Workflow Orchestration", "Knowledge Graph", "AI Playground", "Multi-tenant"],
              },
            ].map((p) => (
              <div key={p.phase} className={`rounded-lg border p-4 ${p.color}`}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-gray-700">{p.phase}</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${p.statusColor}`}>
                    {p.status}
                  </span>
                </div>
                <ul className="space-y-1">
                  {p.items.map((item) => (
                    <li key={item} className="text-xs text-gray-600 flex items-center gap-1.5">
                      <span className="w-1 h-1 rounded-full bg-gray-400 shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
