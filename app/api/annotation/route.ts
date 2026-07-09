import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

const SAMPLE_DOCS = [
  {
    id: "d1",
    text: "Dr. Sarah Johnson at Johns Hopkins Hospital in Baltimore, MD treated patients with COVID-19 using Remdesivir protocol on March 15, 2024.",
    source: "clinical_notes",
  },
  {
    id: "d2",
    text: "Blue Cross Blue Shield denied coverage for the MRI scan requested by Dr. Michael Chen at Stanford Medical Center for patient John Smith.",
    source: "insurance_claims",
  },
  {
    id: "d3",
    text: "Pfizer and Moderna both reported strong Q3 earnings from their mRNA vaccine portfolios sold to the CDC and WHO.",
    source: "news",
  },
];

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { action } = body;

  if (action === "annotate") {
    const { text, modelId } = body;
    try {
      const es = getESClient();
      const result = await es.ml.inferTrainedModel({
        model_id: modelId,
        docs: [{ text_field: text }],
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  if (action === "classify") {
    const { text, modelId, labels } = body;
    try {
      const es = getESClient();
      const result = await es.ml.inferTrainedModel({
        model_id: modelId,
        docs: [{ text_field: text }],
        inference_config: {
          zero_shot_classification: {
            candidate_labels: labels,
          },
        } as Record<string, unknown>,
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
  }

  if (action === "sample_docs") {
    return NextResponse.json(SAMPLE_DOCS);
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function GET() {
  return NextResponse.json(SAMPLE_DOCS);
}
