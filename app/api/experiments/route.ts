import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";

async function ensure() {
  const es = getESClient();
  const exists = await es.indices.exists({ index: "ab-experiments" });
  if (!exists) {
    await es.indices.create({
      index: "ab-experiments",
      mappings: {
        properties: {
          id: { type: "keyword" },
          name: { type: "keyword" },
          status: { type: "keyword" },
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
    const res = await es.search({ index: "ab-experiments", size: 100, sort: [{ createdAt: "desc" }] });
    return NextResponse.json(res.hits.hits.map((h) => h._source));
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensure();
    const body = await req.json();
    const es = getESClient();
    body.createdAt = body.createdAt ?? new Date().toISOString();
    await es.index({ index: "ab-experiments", id: body.id, document: body, refresh: true });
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
    await es.delete({ index: "ab-experiments", id, refresh: true });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
