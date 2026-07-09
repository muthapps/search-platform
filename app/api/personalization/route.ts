import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { PersonalizationConfig, Experiment } from "@/types";

async function ensure() {
  const es = getESClient();
  for (const idx of [INDICES.personalization, INDICES.experiments, INDICES.signals]) {
    const exists = await es.indices.exists({ index: idx });
    if (!exists) {
      await es.indices.create({
        index: idx,
        mappings: { properties: { id: { type: "keyword" }, indexName: { type: "keyword" }, updatedAt: { type: "date" } } },
      });
    }
  }
}

export async function GET(req: NextRequest) {
  const indexName = req.nextUrl.searchParams.get("indexName");
  const type = req.nextUrl.searchParams.get("type") || "config";
  try {
    await ensure();
    const es = getESClient();
    if (type === "experiments") {
      const query = indexName ? { term: { indexName } } : { match_all: {} };
      const res = await es.search({ index: INDICES.experiments, size: 100, query });
      return NextResponse.json(res.hits.hits.map((h) => h._source));
    }
    if (indexName) {
      const DEFAULT_SIGNALS = [
        { signalType: "click",      enabled: true,  weight: 1.0,  decayDays: 30 },
        { signalType: "conversion", enabled: true,  weight: 3.0,  decayDays: 60 },
        { signalType: "impression", enabled: false, weight: 0.1,  decayDays: 7  },
        { signalType: "bookmark",   enabled: true,  weight: 2.0,  decayDays: 90 },
        { signalType: "skip",       enabled: false, weight: -0.5, decayDays: 14 },
      ];
      try {
        const doc = await es.get({ index: INDICES.personalization, id: indexName });
        const src = doc._source as PersonalizationConfig;
        // Always ensure signals and features arrays exist
        return NextResponse.json({
          ...src,
          signals: (src.signals && src.signals.length > 0) ? src.signals : DEFAULT_SIGNALS,
          features: src.features ?? [],
        });
      } catch {
        return NextResponse.json({
          id: indexName, indexName,
          signals: DEFAULT_SIGNALS,
          features: [],
          updatedAt: new Date().toISOString(),
        });
      }
    }
    return NextResponse.json([]);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensure();
    const body = await req.json();
    const es = getESClient();
    if (body.variants) {
      // It's an experiment
      const exp = body as Experiment;
      exp.createdAt = exp.createdAt ?? new Date().toISOString();
      await es.index({ index: INDICES.experiments, id: exp.id, document: exp, refresh: true });
    } else {
      // It's a personalization config
      const config = body as PersonalizationConfig;
      config.updatedAt = new Date().toISOString();
      await es.index({ index: INDICES.personalization, id: config.indexName, document: config, refresh: true });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
