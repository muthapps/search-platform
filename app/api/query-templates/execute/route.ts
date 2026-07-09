import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

function fillTemplate(template: string, params: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const val = params[key];
    return val !== undefined ? JSON.stringify(val).replace(/^"|"$/g, "") : `{{${key}}}`;
  });
}

export async function POST(req: NextRequest) {
  try {
    const { indexName, template, body: rawBody, params = {}, size = 10 } = await req.json();
    let body: Record<string, unknown>;
    if (rawBody !== undefined) {
      // Pre-built query body passed directly (from Query Lab builder)
      body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    } else {
      const filled = fillTemplate(template ?? "{}", params);
      try {
        body = JSON.parse(filled);
      } catch {
        return NextResponse.json({ error: `Template parse error after substitution: ${filled}` }, { status: 400 });
      }
    }

    const es = getESClient();
    const start = Date.now();
    const res = await es.search({ index: indexName, size, ...body });
    const took = Date.now() - start;

    return NextResponse.json({
      hits: res.hits.hits.map((h) => ({ id: h._id, score: h._score ?? 0, source: h._source })),
      total: typeof res.hits.total === "number" ? res.hits.total : (res.hits.total as { value: number })?.value ?? 0,
      took,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
