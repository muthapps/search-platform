import { NextRequest, NextResponse } from "next/server";
import { getSchema, applySchemaToIndex } from "@/lib/schema";

export async function POST(req: NextRequest) {
  try {
    const { schemaId } = await req.json();
    const schema = await getSchema(schemaId);
    if (!schema) {
      return NextResponse.json({ error: "Schema not found" }, { status: 404 });
    }
    await applySchemaToIndex(schema);
    return NextResponse.json({ ok: true, indexName: schema.indexName });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
