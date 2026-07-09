import { NextRequest, NextResponse } from "next/server";
import {
  loadConnectionConfig,
  saveConnectionConfig,
  clearConnectionConfig,
  buildClient,
  type ConnectionConfig,
} from "@/lib/connection";
import { resetESClient } from "@/lib/elasticsearch";

export async function GET() {
  const config = loadConnectionConfig();
  if (!config) return NextResponse.json({ connected: false, config: null });

  // Mask password / apiKey before returning to client
  const safe: Partial<ConnectionConfig> = { ...config };
  if (safe.password) safe.password = "••••••••";
  if (safe.apiKey) safe.apiKey = safe.apiKey.slice(0, 6) + "••••••••";

  try {
    const es = buildClient(config);
    const info = await es.info();
    return NextResponse.json({
      connected: true,
      config: safe,
      cluster: {
        name: info.cluster_name,
        version: info.version.number,
        tagline: info.tagline,
      },
    });
  } catch {
    return NextResponse.json({ connected: false, config: safe, cluster: null });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { config, test } = (await req.json()) as {
      config: ConnectionConfig;
      test?: boolean;
    };

    const es = buildClient(config);

    let clusterInfo = null;
    try {
      const info = await es.info();
      clusterInfo = {
        name: info.cluster_name,
        version: info.version.number,
        tagline: info.tagline,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return NextResponse.json(
        { ok: false, error: `Connection failed: ${msg}` },
        { status: 400 }
      );
    }

    if (!test) {
      saveConnectionConfig(config);
      resetESClient();
    }

    return NextResponse.json({ ok: true, cluster: clusterInfo });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function DELETE() {
  clearConnectionConfig();
  resetESClient();
  return NextResponse.json({ ok: true });
}
