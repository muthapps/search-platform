import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES, ensurePlatformIndices } from "@/lib/elasticsearch";
import type { BusinessRule } from "@/types";

export async function GET(req: NextRequest) {
  const schemaId = req.nextUrl.searchParams.get("schemaId");
  try {
    await ensurePlatformIndices();
    const es = getESClient();
    const res = await es.search({
      index: INDICES.rules,
      size: 100,
      query: schemaId ? { term: { schemaId } } : { match_all: {} },
      sort: [{ priority: { order: "asc" } }],
    });
    const rules = (res.hits.hits as Array<{ _source: BusinessRule }>).map(
      (h) => h._source
    );
    return NextResponse.json(rules);
  } catch {
    return NextResponse.json([]);
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensurePlatformIndices();
    const es = getESClient();
    const rule = (await req.json()) as BusinessRule;
    if (!rule.id) rule.id = `rule-${Date.now()}`;
    if (!rule.createdAt) rule.createdAt = new Date().toISOString();
    await es.index({
      index: INDICES.rules,
      id: rule.id,
      document: rule,
      refresh: true,
    });
    return NextResponse.json({ ok: true, id: rule.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    const es = getESClient();
    await es.delete({ index: INDICES.rules, id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
