import { NextRequest, NextResponse } from "next/server";
import { executeSearch } from "@/lib/search";
import { getSchema, schemaFromMappings } from "@/lib/schema";
import type { IndexSchema, SearchRequest } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as Partial<SearchRequest> & { indexName?: string };
    const indexName = body.indexName ?? body.schemaId ?? "healthcare-providers";

    const searchReq: SearchRequest = {
      query: body.query || "*",
      filters: body.filters || {},
      page: body.page || 1,
      hitsPerPage: body.hitsPerPage || 10,
      sort: body.sort,
      searchMode: body.searchMode || "keyword",
      schemaId: indexName,
    };

    // Try saved schema first, fall back to live mappings
    let schema: IndexSchema | null = null;
    try { schema = await getSchema(indexName); } catch { /* ignore */ }
    if (!schema || schema.fields.length === 0) {
      schema = await schemaFromMappings(indexName);
    }

    const result = await executeSearch(searchReq, schema);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
