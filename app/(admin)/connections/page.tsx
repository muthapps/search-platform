"use client";

import { useState, useEffect } from "react";
import {
  Plug,
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
  EyeOff,
  Trash2,
  AlertCircle,
  Server,
  ChevronDown,
} from "lucide-react";
import { PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type AuthType = "basic" | "apikey" | "cloud";

interface ClusterInfo {
  name: string;
  version: string;
  tagline: string;
}

interface ConnectionState {
  connected: boolean;
  config: {
    type: AuthType;
    url?: string;
    username?: string;
    password?: string;
    apiKey?: string;
    cloudId?: string;
    savedAt?: string;
  } | null;
  cluster: ClusterInfo | null;
}

const PRESETS = [
  { label: "Local (no auth)", url: "http://localhost:9200", type: "basic" as AuthType, username: "", password: "" },
  { label: "Local (elastic/changeme)", url: "http://localhost:9200", type: "basic" as AuthType, username: "elastic", password: "changeme" },
  { label: "Elastic Cloud", url: "", type: "cloud" as AuthType, username: "", password: "" },
];

export default function ConnectionsPage() {
  const [current, setCurrent] = useState<ConnectionState | null>(null);
  const [authType, setAuthType] = useState<AuthType>("basic");
  const [url, setUrl] = useState("http://localhost:9200");
  const [username, setUsername] = useState("elastic");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [cloudId, setCloudId] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; cluster?: ClusterInfo; error?: string } | null>(null);
  const [showPresets, setShowPresets] = useState(false);

  useEffect(() => {
    fetch("/api/connection")
      .then((r) => r.json())
      .then((data: ConnectionState) => {
        setCurrent(data);
        if (data.config) {
          setAuthType(data.config.type ?? "basic");
          setUrl(data.config.url ?? "");
          setUsername(data.config.username ?? "");
          setCloudId(data.config.cloudId ?? "");
          // Don't pre-fill masked secrets
        }
      })
      .catch(() => {});
  }, []);

  function buildConfig() {
    return { type: authType, url, username, password, apiKey, cloudId };
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: buildConfig(), test: true }),
      });
      const data = await res.json();
      setTestResult(data);
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: buildConfig(), test: false }),
      });
      const data = await res.json();
      if (data.ok) {
        setCurrent({ connected: true, config: buildConfig(), cluster: data.cluster });
        setTestResult({ ok: true, cluster: data.cluster });
      } else {
        setTestResult({ ok: false, error: data.error });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnect() {
    await fetch("/api/connection", { method: "DELETE" });
    setCurrent({ connected: false, config: null, cluster: null });
    setTestResult(null);
  }

  function applyPreset(preset: (typeof PRESETS)[number]) {
    setAuthType(preset.type);
    setUrl(preset.url);
    setUsername(preset.username);
    setPassword(preset.password);
    setShowPresets(false);
    setTestResult(null);
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <PageHeader
        title="Connections"
        description="Configure your Elasticsearch connection"
        breadcrumbs={[{ label: "Administration" }, { label: "Connections" }]}
      />

      <div className="flex-1 overflow-y-auto p-6 space-y-5 max-w-2xl">

        {/* Current connection status banner */}
        {current && (
          <div className={cn(
            "rounded-lg border px-5 py-4 flex items-center justify-between",
            current.connected ? "bg-green-50 border-green-200" : "bg-gray-50 border-gray-200"
          )}>
            <div className="flex items-center gap-3">
              {current.connected
                ? <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0" />
                : <XCircle className="w-5 h-5 text-gray-400 shrink-0" />}
              <div>
                {current.connected && current.cluster ? (
                  <>
                    <p className="text-sm font-semibold text-green-800">
                      Connected to <span className="font-mono">{current.cluster.name}</span>
                    </p>
                    <p className="text-xs text-green-700 mt-0.5">
                      Elasticsearch {current.cluster.version}
                      {current.config?.url && <> · {current.config.url}</>}
                      {current.config?.savedAt && (
                        <> · saved {new Date(current.config.savedAt).toLocaleString()}</>
                      )}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium text-gray-600">Not connected</p>
                    <p className="text-xs text-gray-500 mt-0.5">Configure a connection below</p>
                  </>
                )}
              </div>
            </div>
            {current.connected && (
              <Button variant="outline" size="sm" onClick={handleDisconnect} className="text-red-600 hover:text-red-700 hover:border-red-300">
                <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Disconnect
              </Button>
            )}
          </div>
        )}

        {/* Connection form */}
        <div className="bg-white rounded-lg border overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3 border-b bg-muted/20">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Plug className="w-4 h-4" /> Connection Settings
            </h3>
            {/* Presets dropdown */}
            <div className="relative">
              <Button variant="outline" size="sm" onClick={() => setShowPresets(!showPresets)} className="gap-1">
                Presets <ChevronDown className="w-3 h-3" />
              </Button>
              {showPresets && (
                <div className="absolute right-0 top-full mt-1 bg-white border rounded-lg shadow-md z-10 w-56 py-1">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => applyPreset(p)}
                      className="w-full text-left px-4 py-2 text-sm hover:bg-muted transition-colors"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Auth type tabs */}
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-2 block">
                Authentication Type
              </label>
              <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit">
                {([
                  { value: "basic", label: "Username / Password" },
                  { value: "apikey", label: "API Key" },
                  { value: "cloud", label: "Elastic Cloud" },
                ] as { value: AuthType; label: string }[]).map((t) => (
                  <button
                    key={t.value}
                    onClick={() => { setAuthType(t.value); setTestResult(null); }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs font-medium transition-colors",
                      authType === t.value
                        ? "bg-white shadow-sm text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Cloud ID */}
            {authType === "cloud" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Cloud ID</label>
                <Input
                  value={cloudId}
                  onChange={(e) => setCloudId(e.target.value)}
                  placeholder="my-deployment:dXMtZWFzdC0x..."
                  className="font-mono text-xs"
                />
                <p className="text-xs text-muted-foreground">
                  Found in the Elastic Cloud console under your deployment.
                </p>
              </div>
            )}

            {/* URL (basic + apikey) */}
            {authType !== "cloud" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Elasticsearch URL</label>
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="http://localhost:9200"
                  className="font-mono"
                />
              </div>
            )}

            {/* Basic auth fields */}
            {(authType === "basic" || authType === "cloud") && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Username</label>
                  <Input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="elastic"
                    autoComplete="username"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Password</label>
                  <div className="relative">
                    <Input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={current?.config?.password ?? "Enter password"}
                      autoComplete="current-password"
                      className="pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* API Key */}
            {authType === "apikey" && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">API Key</label>
                <div className="relative">
                  <Input
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="base64-encoded API key"
                    className="font-mono pr-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Encoded API key from Kibana → Stack Management → API Keys.
                </p>
              </div>
            )}

            {/* Test result */}
            {testResult && (
              <div className={cn(
                "flex items-start gap-3 rounded-lg px-4 py-3 text-sm",
                testResult.ok ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"
              )}>
                {testResult.ok
                  ? <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5" />
                  : <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />}
                <div>
                  {testResult.ok && testResult.cluster ? (
                    <>
                      <p className="font-medium text-green-800">Connection successful</p>
                      <p className="text-xs text-green-700 mt-0.5">
                        Cluster: <strong>{testResult.cluster.name}</strong> · ES {testResult.cluster.version}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-red-800">Connection failed</p>
                      <p className="text-xs text-red-700 mt-0.5 font-mono break-all">{testResult.error}</p>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-1">
              <Button onClick={handleSave} disabled={saving || testing}>
                {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Connecting…</> : "Save & Connect"}
              </Button>
              <Button variant="outline" onClick={handleTest} disabled={testing || saving}>
                {testing ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Testing…</> : "Test Connection"}
              </Button>
            </div>
          </div>
        </div>

        {/* Info card */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex gap-3">
          <Server className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs text-blue-800 space-y-1">
            <p className="font-medium">Connection is stored locally</p>
            <p>
              Settings are saved to <code className="bg-blue-100 px-1 rounded">.platform-connection.json</code> in
              the project root. This file is gitignored. Env vars in <code className="bg-blue-100 px-1 rounded">.env.local</code> are
              used as a fallback when no saved connection exists.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
