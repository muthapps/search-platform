import { NextRequest, NextResponse } from "next/server";
import { getESClient, INDICES } from "@/lib/elasticsearch";
import type { OntologyConfig } from "@/types";

export async function POST(req: NextRequest) {
  try {
    const { indexName } = await req.json();
    const es = getESClient();

    // Load ontology config
    let config: OntologyConfig;
    try {
      const doc = await es.get({ index: INDICES.ontology, id: indexName });
      config = doc._source as OntologyConfig;
    } catch {
      return NextResponse.json({ error: "No ontology config found for this index" }, { status: 404 });
    }

    // Build synonym list in ES format
    const synonyms: string[] = [];
    for (const g of config.synonymGroups) {
      if (!g.enabled || g.terms.length === 0) continue;
      if (g.normalized) {
        synonyms.push(`${g.terms.join(", ")} => ${g.normalized}`);
      } else {
        synonyms.push(g.terms.join(", "));
      }
    }

    // Build stopword list
    const stopwords: string[] = config.stopwordLists
      .filter((l) => l.enabled)
      .flatMap((l) => l.words);

    const analysisSettings: Record<string, unknown> = { analysis: {} };
    const analysis = analysisSettings.analysis as Record<string, unknown>;

    if (synonyms.length > 0) {
      analysis.filter = {
        platform_synonyms: { type: "synonym", synonyms },
      };
      analysis.analyzer = {
        platform_search: {
          tokenizer: "standard",
          filter: ["lowercase", "platform_synonyms"],
        },
      };
    }

    if (stopwords.length > 0) {
      const existing = (analysis.filter as Record<string, unknown>) ?? {};
      (analysis.filter as Record<string, unknown>) = {
        ...existing,
        platform_stopwords: { type: "stop", stopwords },
      };
    }

    // Apply to index: close → update settings → open
    await es.indices.close({ index: indexName });
    try {
      await es.indices.putSettings({ index: indexName, settings: analysisSettings });
    } finally {
      await es.indices.open({ index: indexName });
    }

    return NextResponse.json({ ok: true, synonymsApplied: synonyms.length, stopwordsApplied: stopwords.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
