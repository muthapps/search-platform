import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { action } = body;

  if (action === "classify_intent") {
    const { query, modelId, labels } = body;
    try {
      const es = getESClient();
      const result = await es.ml.inferTrainedModel({
        model_id: modelId ?? "cross-encoder/nli-deberta-v3-large",
        docs: [{ text_field: query }],
        inference_config: {
          zero_shot_classification: {
            candidate_labels: labels ?? ["navigational", "informational", "transactional", "comparison", "local"],
          },
        } as Record<string, unknown>,
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  if (action === "ner_query") {
    const { query, modelId } = body;
    try {
      const es = getESClient();
      const result = await es.ml.inferTrainedModel({
        model_id: modelId ?? "elastic/distilbert-base-uncased-finetuned-conll03-english",
        docs: [{ text_field: query }],
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  if (action === "suggestions") {
    const { prefix, index } = body;
    try {
      const es = getESClient();
      const result = await es.search({
        index: index ?? "*",
        size: 0,
        suggest: {
          query_suggest: {
            prefix,
            completion: { field: "suggest", size: 10 },
          },
        },
      });
      return NextResponse.json(result.suggest ?? {});
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
