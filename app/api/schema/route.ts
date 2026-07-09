import { NextRequest, NextResponse } from "next/server";
import { ensurePlatformIndices } from "@/lib/elasticsearch";
import { listSchemas, saveSchema } from "@/lib/schema";
import type { IndexSchema } from "@/types";

export async function GET() {
  try {
    await ensurePlatformIndices();
    const schemas = await listSchemas();
    return NextResponse.json(schemas);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to load schemas" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensurePlatformIndices();
    const schema = (await req.json()) as IndexSchema;
    schema.updatedAt = new Date().toISOString();
    if (!schema.createdAt) schema.createdAt = schema.updatedAt;
    await saveSchema(schema);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to save schema" }, { status: 500 });
  }
}
