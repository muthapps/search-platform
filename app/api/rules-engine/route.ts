import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

async function ensure() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: "query-rules-engine" });
  if (!exists) {
    await es.indices.create({
      index: "query-rules-engine",
      mappings: {
        properties: {
          id: { type: "keyword" },
          name: { type: "keyword" },
          enabled: { type: "boolean" },
          priority: { type: "integer" },
          createdAt: { type: "date" },
        },
      },
    });
  }
}

export async function GET() {
  try {
    await ensure();
    const es = getESClient();
    const res = await es.search({
      index: "query-rules-engine",
      size: 100,
      sort: [{ priority: "asc" }, { createdAt: "desc" }],
    });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.action === "test") {
    const { query, rules } = body;
    const triggered: unknown[] = [];
    for (const rule of (rules ?? [])) {
      let matches = false;
      if (rule.condition.type === "exact_match") {
        matches = query.toLowerCase() === rule.condition.value.toLowerCase();
      } else if (rule.condition.type === "contains") {
        matches = query.toLowerCase().includes(rule.condition.value.toLowerCase());
      } else if (rule.condition.type === "regex") {
        try { matches = new RegExp(rule.condition.value, "i").test(query); } catch {}
      }
      if (matches) triggered.push(rule);
    }
    return NextResponse.json({ triggered, query });
  }

  try {
    await ensure();
    const es = getESClient();
    body.createdAt = body.createdAt ?? new Date().toISOString();
    await es.index({ index: "query-rules-engine", id: body.id, document: body, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  try {
    const es = getESClient();
    await es.delete({ index: "query-rules-engine", id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
