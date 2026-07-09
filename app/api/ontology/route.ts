import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { OntologyConfig } from "@/types";

async function ensureIndex() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: INDICES.ontology });
  if (!exists) {
    await es.indices.create({
      index: INDICES.ontology,
      mappings: { properties: { indexName: { type: "keyword" }, updatedAt: { type: "date" } } },
    });
  }
}

export async function GET(req: NextRequest) {
  const indexName = req.nextUrl.searchParams.get("indexName");
  try {
    await ensureIndex();
    const es = getESClient();
    if (indexName) {
      try {
        const doc = await es.get({ index: INDICES.ontology, id: indexName });
        return NextResponse.json(doc._source);
      } catch {
        return NextResponse.json({ id: indexName, indexName, synonymGroups: [], stopwordLists: [], updatedAt: new Date().toISOString() });
      }
    }
    const res = await es.search({ index: INDICES.ontology, size: 100 });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureIndex();
    const config = await req.json() as OntologyConfig;
    config.updatedAt = new Date().toISOString();
    const es = getESClient();
    await es.index({ index: INDICES.ontology, id: config.indexName, document: config, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
