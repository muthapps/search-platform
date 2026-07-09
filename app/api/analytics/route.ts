import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES, ensurePlatformIndices } from "@/lib/elasticsearch";

export async function GET(req: NextRequest) {
  const schemaId = req.nextUrl.searchParams.get("schemaId");
  const range = req.nextUrl.searchParams.get("range") || "7d";

  const rangeMap: Record<string, string> = {
    "1d": "now-1d/h",
    "7d": "now-7d/d",
    "30d": "now-30d/d",
  };
  const gte = rangeMap[range] || "now-7d/d";
  const calendarInterval = range === "1d" ? "hour" : "day";

  try {
    await ensurePlatformIndices();
    const es = getESClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const baseFilter: any[] = [{ range: { timestamp: { gte, lte: "now" } } }];
    if (schemaId) baseFilter.push({ term: { schemaId } });

    const res = await es.search({
      index: INDICES.queryLogs,
      size: 0,
      query: { bool: { filter: baseFilter } },
      aggs: {
        total_queries: { value_count: { field: "query.keyword" } },
        zero_results: { filter: { term: { resultCount: 0 } } },
        avg_latency: { avg: { field: "took" } },
        top_queries: {
          terms: { field: "query.keyword", size: 20, order: { _count: "desc" } },
          aggs: {
            avg_results: { avg: { field: "resultCount" } },
            avg_took: { avg: { field: "took" } },
          },
        },
        zero_result_queries: {
          filter: { term: { resultCount: 0 } },
          aggs: { queries: { terms: { field: "query.keyword", size: 20 } } },
        },
        search_modes: { terms: { field: "searchMode", size: 5 } },
        queries_over_time: {
          date_histogram: {
            field: "timestamp",
            calendar_interval: calendarInterval,
            min_doc_count: 0,
            extended_bounds: { min: gte, max: "now" },
          },
        },
        latency_percentiles: {
          percentiles: { field: "took", percents: [50, 90, 95, 99] },
        },
        // Results count distribution
        results_distribution: {
          range: {
            field: "resultCount",
            ranges: [
              { key: "0", from: 0, to: 1 },
              { key: "1–5", from: 1, to: 6 },
              { key: "6–20", from: 6, to: 21 },
              { key: "21–100", from: 21, to: 101 },
              { key: "100+", from: 101 },
            ],
          },
        },
        // Latency distribution buckets
        latency_distribution: {
          range: {
            field: "took",
            ranges: [
              { key: "< 50ms", from: 0, to: 50 },
              { key: "50–200ms", from: 50, to: 200 },
              { key: "200–500ms", from: 200, to: 500 },
              { key: "500ms–1s", from: 500, to: 1000 },
              { key: "> 1s", from: 1000 },
            ],
          },
        },
        // Top indices/schemas searched
        top_indices: {
          terms: { field: "schemaId", size: 10, order: { _count: "desc" } },
          aggs: {
            avg_took: { avg: { field: "took" } },
            zero_results: { filter: { term: { resultCount: 0 } } },
          },
        },
        // Hour-of-day pattern (always use hour agg for this)
        hourly_pattern: {
          date_histogram: {
            field: "timestamp",
            calendar_interval: "hour",
            min_doc_count: 0,
            extended_bounds: { min: gte, max: "now" },
          },
        },
        // Unique queries (cardinality)
        unique_queries: { cardinality: { field: "query.keyword" } },
        // Avg result count
        avg_result_count: { avg: { field: "resultCount" } },
      },
    });

    const aggs = res.aggregations as Record<string, unknown>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const getVal = (key: string): any => aggs?.[key];

    const totalQueries = getVal("total_queries")?.value ?? 0;
    const zeroResultCount = getVal("zero_results")?.doc_count ?? 0;
    const avgLatency = getVal("avg_latency")?.value ?? 0;
    const uniqueQueries = getVal("unique_queries")?.value ?? 0;
    const avgResultCount = getVal("avg_result_count")?.value ?? 0;

    const topQueries = (getVal("top_queries")?.buckets ?? []).map(
      (b: { key: string; doc_count: number; avg_results: { value: number | null }; avg_took: { value: number | null } }) => ({
        query: b.key,
        count: b.doc_count,
        avgResults: Math.round(b.avg_results?.value ?? 0),
        avgTook: Math.round(b.avg_took?.value ?? 0),
      })
    );

    const zeroResultQueries = (getVal("zero_result_queries")?.queries?.buckets ?? []).map(
      (b: { key: string; doc_count: number }) => ({ query: b.key, count: b.doc_count })
    );

    const searchModes = (getVal("search_modes")?.buckets ?? []).map(
      (b: { key: string; doc_count: number }) => ({ mode: b.key, count: b.doc_count })
    );

    const queriesOverTime = (getVal("queries_over_time")?.buckets ?? []).map(
      (b: { key_as_string: string; key: number; doc_count: number }) => ({
        date: b.key_as_string,
        ts: b.key,
        count: b.doc_count,
      })
    );

    const percentiles = getVal("latency_percentiles")?.values ?? {};

    const resultsDistribution = (getVal("results_distribution")?.buckets ?? []).map(
      (b: { key: string; doc_count: number }) => ({ label: b.key, count: b.doc_count })
    );

    const latencyDistribution = (getVal("latency_distribution")?.buckets ?? []).map(
      (b: { key: string; doc_count: number }) => ({ label: b.key, count: b.doc_count })
    );

    const topIndices = (getVal("top_indices")?.buckets ?? []).map(
      (b: { key: string; doc_count: number; avg_took: { value: number | null }; zero_results: { doc_count: number } }) => ({
        index: b.key,
        count: b.doc_count,
        avgTook: Math.round(b.avg_took?.value ?? 0),
        zeroResultRate: b.doc_count > 0 ? Math.round((b.zero_results.doc_count / b.doc_count) * 100) : 0,
      })
    );

    // Aggregate hourly_pattern into hour-of-day (0–23) to show peak hours
    const hourOfDayMap: Record<number, number> = {};
    for (const b of (getVal("hourly_pattern")?.buckets ?? [])) {
      const hour = new Date(b.key_as_string).getUTCHours();
      hourOfDayMap[hour] = (hourOfDayMap[hour] ?? 0) + b.doc_count;
    }
    const hourlyPattern = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      count: hourOfDayMap[h] ?? 0,
    }));

    return NextResponse.json({
      totalQueries,
      zeroResultCount,
      zeroResultRate: totalQueries > 0 ? (zeroResultCount / totalQueries) * 100 : 0,
      avgLatency: Math.round(avgLatency),
      avgResultCount: Math.round(avgResultCount * 10) / 10,
      uniqueQueries,
      topQueries,
      zeroResultQueries,
      searchModes,
      queriesOverTime,
      percentiles,
      resultsDistribution,
      latencyDistribution,
      topIndices,
      hourlyPattern,
      range,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
