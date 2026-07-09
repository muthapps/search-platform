import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";

export async function POST(req: NextRequest) {
  try {
    const { signalType, docId, query, indexName, position, sessionId } = await req.json();
    const es = getESClient();
    const exists = await es.indices.exists({ index: INDICES.signals });
    if (!exists) {
      await es.indices.create({
        index: INDICES.signals,
        mappings: {
          properties: {
            signalType: { type: "keyword" },
            docId: { type: "keyword" },
            query: { type: "text", fields: { keyword: { type: "keyword" } } },
            indexName: { type: "keyword" },
            position: { type: "integer" },
            sessionId: { type: "keyword" },
            timestamp: { type: "date" },
          },
        },
      });
    }
    await es.index({
      index: INDICES.signals,
      document: { signalType, docId, query, indexName, position, sessionId, timestamp: new Date().toISOString() },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
