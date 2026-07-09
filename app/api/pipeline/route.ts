import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { SearchPipeline } from "@/types";

async function ensure() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: INDICES.pipelines });
  if (!exists) {
    await es.indices.create({
      index: INDICES.pipelines,
      mappings: { properties: { id: { type: "keyword" }, name: { type: "text" }, indexName: { type: "keyword" }, active: { type: "boolean" }, updatedAt: { type: "date" } } },
    });
  }
}

export async function GET(req: NextRequest) {
  const indexName = req.nextUrl.searchParams.get("indexName");
  try {
    await ensure();
    const es = getESClient();
    const query = indexName ? { term: { indexName } } : { match_all: {} };
    const res = await es.search({ index: INDICES.pipelines, size: 100, query, sort: [{ updatedAt: { order: "desc" } }] });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensure();
    const pipeline = await req.json() as SearchPipeline;
    pipeline.updatedAt = new Date().toISOString();
    if (!pipeline.createdAt) pipeline.createdAt = pipeline.updatedAt;
    const es = getESClient();
    await es.index({ index: INDICES.pipelines, id: pipeline.id, document: pipeline, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    const es = getESClient();
    await es.delete({ index: INDICES.pipelines, id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
