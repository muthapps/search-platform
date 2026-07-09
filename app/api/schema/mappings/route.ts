import { NextRequest, NextResponse } from "next/server";
import { schemaFromMappings } from "@/lib/schema";

export async function GET(req: NextRequest) {
  const index = req.nextUrl.searchParams.get("index");
  if (!index) {
    return NextResponse.json({ error: "index param required" }, { status: 400 });
  }
  try {
    const schema = await schemaFromMappings(index);
    return NextResponse.json(schema);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
