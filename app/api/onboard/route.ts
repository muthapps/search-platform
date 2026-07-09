import { NextRequest, NextResponse } from "next/server";
import { detectSchemaFromSample } from "@/lib/schema";
import { getESClient, ensurePlatformIndices } from "@/lib/elasticsearch";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const indexName = formData.get("indexName") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const text = await file.text();
    let records: Record<string, unknown>[] = [];

    if (file.name.endsWith(".json")) {
      const parsed = JSON.parse(text);
      records = Array.isArray(parsed) ? parsed : [parsed];
    } else if (file.name.endsWith(".csv") || file.name.endsWith(".tsv")) {
      const sep = file.name.endsWith(".tsv") ? "\t" : ",";
      const lines = text.split("\n").filter(Boolean);
      const headers = lines[0].split(sep).map((h) => h.trim().replace(/^"|"$/g, ""));
      records = lines.slice(1).map((line) => {
        const vals = line.split(sep).map((v) => v.trim().replace(/^"|"$/g, ""));
        return Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? ""]));
      });
    } else {
      return NextResponse.json(
        { error: "Unsupported file type. Use .json, .csv, or .tsv" },
        { status: 400 }
      );
    }

    const detectedFields = detectSchemaFromSample(records);

    // If an index name is provided, index the data
    if (indexName && records.length > 0) {
      const es = getESClient();

      // Bulk index in batches of 500
      const BATCH = 500;
      let indexed = 0;
      for (let i = 0; i < records.length; i += BATCH) {
        const batch = records.slice(i, i + BATCH);
        const ops = batch.flatMap((doc) => [{ index: { _index: indexName } }, doc]);
        await es.bulk({ operations: ops, refresh: i + BATCH >= records.length });
        indexed += batch.length;
      }

      return NextResponse.json({
        ok: true,
        indexed,
        detectedFields,
        indexName,
      });
    }

    return NextResponse.json({
      ok: true,
      preview: records.slice(0, 5),
      detectedFields,
      totalRecords: records.length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
