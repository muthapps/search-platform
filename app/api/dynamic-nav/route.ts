import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export async function GET(req: NextRequest) {
  const index = req.nextUrl.searchParams.get("index") ?? "providers";
  const field = req.nextUrl.searchParams.get("field") ?? "specialty";
  const query = req.nextUrl.searchParams.get("q") ?? "";

  try {
    const es = getESClient();
    const res = await es.search({
      index,
      size: 0,
      ...(query ? { query: { multi_match: { query, fields: ["*"] } } } : {}),
      aggs: {
        facet_values: {
          terms: { field, size: 20, order: { _count: "desc" } },
          aggs: { avg_score: { avg: { field: "_score" } } },
        },
      },
    });

    const buckets = (res.aggregations?.facet_values as { buckets: { key: string; doc_count: number }[] })?.buckets ?? [];
    return NextResponse.json(buckets.map((b) => ({ value: b.key, count: b.doc_count })));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { action } = body;

  if (action === "record_signal") {
    const { sessionId, query, facetField, facetValue, signalType } = body;
    try {
      const es = getESClient();
      await es.index({
        index: "dynamic-nav-signals",
        document: {
          sessionId,
          query,
          facetField,
          facetValue,
          signalType,
          timestamp: new Date().toISOString(),
        },
        refresh: true,
      });
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
