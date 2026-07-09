import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { QueryTemplate } from "@/types";

async function ensure() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: INDICES.queryTemplates });
  if (!exists) {
    await es.indices.create({
      index: INDICES.queryTemplates,
      mappings: { properties: { id: { type: "keyword" }, name: { type: "text" }, indexName: { type: "keyword" }, updatedAt: { type: "date" } } },
    });
  }
}

export async function GET() {
  try {
    await ensure();
    const es = getESClient();
    const res = await es.search({ index: INDICES.queryTemplates, size: 100, sort: [{ updatedAt: { order: "desc" } }] });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensure();
    const tpl = await req.json() as QueryTemplate;
    tpl.updatedAt = new Date().toISOString();
    if (!tpl.createdAt) tpl.createdAt = tpl.updatedAt;
    const es = getESClient();
    await es.index({ index: INDICES.queryTemplates, id: tpl.id, document: tpl, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    const es = getESClient();
    await es.delete({ index: INDICES.queryTemplates, id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
