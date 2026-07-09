import * as cheerio from "cheerio";
import { getESClient } from "./elasticsearch";

export interface CrawlConfig {
  seedUrl: string;
  indexName: string;
  maxDepth: number;
  maxPages: number;
  sameDomainOnly: boolean;
  includePattern?: string; // regex string
  excludePattern?: string; // regex string
  delayMs: number;
}

export interface CrawlJob {
  id: string;
  config: CrawlConfig;
  status: "pending" | "running" | "completed" | "failed" | "stopped";
  pagesQueued: number;
  pagesVisited: number;
  pagesIndexed: number;
  pagesSkipped: number;
  errors: { url: string; message: string }[];
  currentUrl?: string;
  startedAt: string;
  completedAt?: string;
  log: string[]; // last N status messages
}

export interface CrawledDocument {
  url: string;
  title: string;
  description: string;
  body: string;
  headings: string[];
  links: string[];
  domain: string;
  path: string;
  crawledAt: string;
  depth: number;
  wordCount: number;
  language?: string;
}

// In-memory job store — survives Next.js hot reload in dev
// In production, replace with Redis/Elasticsearch backed store
const jobs = new Map<string, CrawlJob>();

export function getJob(id: string): CrawlJob | undefined {
  return jobs.get(id);
}

export function listJobs(): CrawlJob[] {
  return Array.from(jobs.values()).sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
  );
}

export function stopJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job || job.status !== "running") return false;
  job.status = "stopped";
  job.completedAt = new Date().toISOString();
  return true;
}

export function startCrawl(config: CrawlConfig): CrawlJob {
  const job: CrawlJob = {
    id: `crawl-${Date.now()}`,
    config,
    status: "pending",
    pagesQueued: 0,
    pagesVisited: 0,
    pagesIndexed: 0,
    pagesSkipped: 0,
    errors: [],
    startedAt: new Date().toISOString(),
    log: [],
  };
  jobs.set(job.id, job);

  // Fire and forget — crawl runs in background
  runCrawl(job).catch((err) => {
    job.status = "failed";
    job.completedAt = new Date().toISOString();
    pushLog(job, `Fatal error: ${err.message}`);
  });

  return job;
}

function pushLog(job: CrawlJob, msg: string) {
  job.log.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
  if (job.log.length > 200) job.log.shift();
}

function normalizeUrl(raw: string, base: string): string | null {
  try {
    const url = new URL(raw, base);
    // Strip fragments and trailing slashes from non-root paths
    url.hash = "";
    return url.toString().replace(/\/$/, "") || url.toString();
  } catch {
    return null;
  }
}

function extractContent($: cheerio.CheerioAPI, url: string, depth: number): CrawledDocument {
  // Remove noise elements
  $("script, style, nav, footer, header, [role=navigation], .nav, .menu, .sidebar, .ad, .advertisement").remove();

  const title = $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    new URL(url).pathname;

  const description =
    $('meta[name="description"]').attr("content")?.trim() ||
    $('meta[property="og:description"]').attr("content")?.trim() ||
    "";

  const language =
    $("html").attr("lang") ||
    $('meta[http-equiv="content-language"]').attr("content") ||
    undefined;

  // Collect headings
  const headings: string[] = [];
  $("h1, h2, h3").each((_, el) => {
    const text = $(el).text().trim();
    if (text) headings.push(text);
  });

  // Main body text — prefer <main> or <article>, fall back to <body>
  const bodyEl = $("main, article, [role=main]").first();
  const bodyText = (bodyEl.length ? bodyEl : $("body"))
    .text()
    .replace(/\s+/g, " ")
    .trim();

  const parsedUrl = new URL(url);

  return {
    url,
    title,
    description,
    body: bodyText.slice(0, 50_000), // cap at 50k chars
    headings: headings.slice(0, 20),
    links: [],
    domain: parsedUrl.hostname,
    path: parsedUrl.pathname,
    crawledAt: new Date().toISOString(),
    depth,
    wordCount: bodyText.split(/\s+/).filter(Boolean).length,
    language,
  };
}

async function runCrawl(job: CrawlJob): Promise<void> {
  const { config } = job;
  job.status = "running";
  pushLog(job, `Starting crawl from ${config.seedUrl}`);

  const es = getESClient();

  // Ensure index exists with good mappings for web content
  const indexExists = await es.indices.exists({ index: config.indexName });
  if (!indexExists) {
    await es.indices.create({
      index: config.indexName,
      mappings: {
        properties: {
          url:         { type: "keyword" },
          title:       { type: "text", fields: { keyword: { type: "keyword" } } },
          description: { type: "text" },
          body:        { type: "text", analyzer: "english" },
          headings:    { type: "text" },
          domain:      { type: "keyword" },
          path:        { type: "keyword" },
          crawledAt:   { type: "date" },
          depth:       { type: "integer" },
          wordCount:   { type: "integer" },
          language:    { type: "keyword" },
        },
      },
    });
    pushLog(job, `Created index: ${config.indexName}`);
  }

  const seedDomain = new URL(config.seedUrl).hostname;
  const includeRe = config.includePattern ? new RegExp(config.includePattern) : null;
  const excludeRe = config.excludePattern ? new RegExp(config.excludePattern) : null;

  // BFS queue: { url, depth }
  const queue: { url: string; depth: number }[] = [
    { url: normalizeUrl(config.seedUrl, config.seedUrl)!, depth: 0 },
  ];
  const visited = new Set<string>();
  job.pagesQueued = 1;

  while (queue.length > 0 && job.status === "running") {
    if (job.pagesVisited >= config.maxPages) {
      pushLog(job, `Reached max pages limit (${config.maxPages})`);
      break;
    }

    const { url, depth } = queue.shift()!;

    if (visited.has(url)) continue;
    visited.add(url);
    job.currentUrl = url;
    job.pagesVisited++;

    pushLog(job, `[${job.pagesVisited}/${config.maxPages}] ${url}`);

    // Fetch
    let html: string;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent": "SearchPlatformBot/1.0 (compatible; web crawler)",
          "Accept": "text/html",
        },
        redirect: "follow",
      });
      clearTimeout(timeout);

      const ct = res.headers.get("content-type") ?? "";
      if (!ct.includes("text/html")) {
        job.pagesSkipped++;
        pushLog(job, `  Skipped (non-HTML: ${ct})`);
        continue;
      }
      html = await res.text();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      job.errors.push({ url, message: msg });
      pushLog(job, `  Error: ${msg}`);
      continue;
    }

    // Parse
    const $ = cheerio.load(html);

    // Extract outbound links before content extraction removes elements
    const outboundLinks: string[] = [];
    $("a[href]").each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      const resolved = normalizeUrl(href, url);
      if (!resolved) return;
      if (!resolved.startsWith("http")) return;
      if (config.sameDomainOnly && new URL(resolved).hostname !== seedDomain) return;
      if (includeRe && !includeRe.test(resolved)) return;
      if (excludeRe && excludeRe.test(resolved)) return;
      outboundLinks.push(resolved);
      if (!visited.has(resolved) && depth < config.maxDepth) {
        queue.push({ url: resolved, depth: depth + 1 });
        job.pagesQueued++;
      }
    });

    // Extract content
    const doc = extractContent($, url, depth);
    doc.links = Array.from(new Set(outboundLinks)).slice(0, 100);

    // Index document (upsert by URL)
    try {
      await es.index({
        index: config.indexName,
        id: Buffer.from(url).toString("base64").slice(0, 512),
        document: doc,
      });
      job.pagesIndexed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      job.errors.push({ url, message: `Index error: ${msg}` });
    }

    // Polite delay
    if (config.delayMs > 0) {
      await new Promise((r) => setTimeout(r, config.delayMs));
    }
  }

  if (job.status === "running") {
    job.status = "completed";
  }
  job.completedAt = new Date().toISOString();
  job.currentUrl = undefined;
  pushLog(
    job,
    `Done — ${job.pagesIndexed} pages indexed, ${job.pagesSkipped} skipped, ${job.errors.length} errors`
  );
}
