import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { ExperienceConfig } from "@/types";

async function ensure() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: INDICES.experiences });
  if (!exists) {
    await es.indices.create({
      index: INDICES.experiences,
      mappings: { properties: { id: { type: "keyword" }, name: { type: "text" }, indexName: { type: "keyword" }, updatedAt: { type: "date" } } },
    });
  }
}

export async function GET(req: NextRequest) {
  const indexName = req.nextUrl.searchParams.get("indexName");
  try {
    await ensure();
    const es = getESClient();
    const query = indexName ? { term: { indexName } } : { match_all: {} };
    const res = await es.search({ index: INDICES.experiences, size: 100, query, sort: [{ updatedAt: { order: "desc" } }] });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensure();
    const config = await req.json() as ExperienceConfig;
    config.updatedAt = new Date().toISOString();
    if (!config.createdAt) config.createdAt = config.updatedAt;
    const es = getESClient();
    await es.index({ index: INDICES.experiences, id: config.id, document: config, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    const es = getESClient();
    await es.delete({ index: INDICES.experiences, id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
