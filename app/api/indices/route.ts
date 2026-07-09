import { NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export interface IndexInfo {
  name: string;
  docCount: number;
  sizeBytes: number;
  status: string;
}

export async function GET() {
  try {
    const es = getESClient();
    const stats = await es.cat.indices({
      format: "json",
      h: "index,docs.count,store.size,health",
      s: "docs.count:desc",
    });

    const indices: IndexInfo[] = (stats as Array<{
      index: string;
      "docs.count": string;
      "store.size": string;
      health: string;
    }>)
      .filter((i) => !i.index.startsWith(".")) // hide system indices
      .map((i) => ({
        name: i.index,
        docCount: parseInt(i["docs.count"] || "0", 10),
        sizeBytes: parseSize(i["store.size"] || "0b"),
        status: i.health,
      }));

    return NextResponse.json(indices);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

function parseSize(s: string): number {
  const n = parseFloat(s);
  if (s.endsWith("kb")) return n * 1024;
  if (s.endsWith("mb")) return n * 1024 * 1024;
  if (s.endsWith("gb")) return n * 1024 * 1024 * 1024;
  return n;
}
