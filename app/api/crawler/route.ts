import { NextRequest, NextResponse } from "next/server";
import { startCrawl, listJobs, type CrawlConfig } from "@/lib/crawler";

export async function GET() {
  return NextResponse.json(listJobs());
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as CrawlConfig;

    if (!body.seedUrl || !body.indexName) {
      return NextResponse.json({ error: "seedUrl and indexName are required" }, { status: 400 });
    }

    // Validate URL
    try { new URL(body.seedUrl); } catch {
      return NextResponse.json({ error: "Invalid seed URL" }, { status: 400 });
    }

    const config: CrawlConfig = {
      seedUrl: body.seedUrl,
      indexName: body.indexName.toLowerCase().replace(/[^a-z0-9_-]/g, "-"),
      maxDepth: Math.min(body.maxDepth ?? 3, 10),
      maxPages: Math.min(body.maxPages ?? 100, 5000),
      sameDomainOnly: body.sameDomainOnly ?? true,
      includePattern: body.includePattern || undefined,
      excludePattern: body.excludePattern || undefined,
      delayMs: Math.max(body.delayMs ?? 300, 0),
    };

    const job = startCrawl(config);
    return NextResponse.json(job);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
