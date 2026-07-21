import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

export const CURATED_MODELS = [
  {
    id: ".elser_model_2",
    name: "ELSER v2",
    task: "sparse_embedding",
    vendor: "Elastic",
    tier: "platinum",
    description: "Elastic Learned Sparse EncodeR — best-in-class sparse retrieval, no GPU required.",
    huggingFace: null,
    elandCmd: null,
    memoryGB: 4,
    tags: ["retrieval", "sparse", "built-in"],
  },
  {
    id: ".multilingual-e5-small",
    name: "Multilingual E5 Small",
    task: "text_embedding",
    vendor: "Elastic",
    tier: "platinum",
    description: "Dense embedding for 100+ languages. Ideal for multilingual semantic search.",
    huggingFace: "intfloat/multilingual-e5-small",
    elandCmd: null,
    memoryGB: 2,
    tags: ["embedding", "multilingual", "dense", "built-in"],
  },
  {
    id: "elastic__rerank",
    name: "Elastic Rerank",
    task: "rerank",
    vendor: "Elastic",
    tier: "enterprise",
    description: "DeBERTa v3 cross-encoder. +40% relevance quality. English-only. Enterprise on self-managed.",
    huggingFace: null,
    elandCmd: null,
    memoryGB: 4,
    tags: ["reranking", "cross-encoder", "built-in"],
  },
  {
    id: "elastic__distilbert-base-uncased-finetuned-conll03-english",
    name: "DistilBERT NER (CoNLL-03)",
    task: "ner",
    vendor: "Elastic / HuggingFace",
    tier: "platinum",
    description: "Named entity recognition: PER, LOC, ORG, MISC. IOB2 tagging. English.",
    huggingFace: "elastic/distilbert-base-uncased-finetuned-conll03-english",
    elandCmd:
      "eland_import_hub_model --cloud-id $CLOUD_ID --es-username elastic --es-password $PASSWORD --hub-model-id elastic/distilbert-base-uncased-finetuned-conll03-english --task-type ner --start",
    memoryGB: 1,
    tags: ["ner", "english", "conll03"],
  },
  {
    id: "dslim__bert-base-ner",
    name: "BERT-base NER (dslim)",
    task: "ner",
    vendor: "dslim / HuggingFace",
    tier: "platinum",
    description: "BERT fine-tuned on CoNLL-03. Slightly higher accuracy than DistilBERT, higher memory.",
    huggingFace: "dslim/bert-base-NER",
    elandCmd:
      "eland_import_hub_model --cloud-id $CLOUD_ID --es-username elastic --es-password $PASSWORD --hub-model-id dslim/bert-base-NER --task-type ner --start",
    memoryGB: 2,
    tags: ["ner", "english", "bert"],
  },
  {
    id: "cross-encoder__ms-marco-minilm-l-6-v2",
    name: "MiniLM-L6 Reranker (MS-MARCO)",
    task: "rerank",
    vendor: "cross-encoder / HuggingFace",
    tier: "platinum",
    description: "Fast cross-encoder for passage reranking. Trained on MS-MARCO. 6 layers, low latency.",
    huggingFace: "cross-encoder/ms-marco-MiniLM-L-6-v2",
    elandCmd:
      "eland_import_hub_model --cloud-id $CLOUD_ID --es-username elastic --es-password $PASSWORD --hub-model-id cross-encoder/ms-marco-MiniLM-L-6-v2 --task-type text_similarity --start",
    memoryGB: 1,
    tags: ["reranking", "cross-encoder", "fast"],
  },
  {
    id: "cross-encoder__nli-deberta-v3-large",
    name: "DeBERTa v3 Large NLI (Zero-Shot)",
    task: "zero_shot_classification",
    vendor: "cross-encoder / HuggingFace",
    tier: "platinum",
    description: "State-of-the-art zero-shot classification. No labeled training data needed. Classify queries into any labels.",
    huggingFace: "cross-encoder/nli-deberta-v3-large",
    elandCmd:
      "eland_import_hub_model --cloud-id $CLOUD_ID --es-username elastic --es-password $PASSWORD --hub-model-id cross-encoder/nli-deberta-v3-large --task-type zero_shot_classification --start",
    memoryGB: 3,
    tags: ["zero-shot", "classification", "deberta"],
  },
  {
    id: "facebook__bart-large-mnli",
    name: "BART Large MNLI (Zero-Shot)",
    task: "zero_shot_classification",
    vendor: "Facebook / HuggingFace",
    tier: "platinum",
    description: "Original zero-shot classification model. Good multilingual generalization. Large but powerful.",
    huggingFace: "facebook/bart-large-mnli",
    elandCmd:
      "eland_import_hub_model --cloud-id $CLOUD_ID --es-username elastic --es-password $PASSWORD --hub-model-id facebook/bart-large-mnli --task-type zero_shot_classification --start",
    memoryGB: 4,
    tags: ["zero-shot", "classification", "bart", "multilingual"],
  },
];

export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get("view") || "catalog";

  if (view === "catalog") {
    return NextResponse.json(CURATED_MODELS);
  }

  // view=deployed — proxy to ES _ml/trained_models
  try {
    const es = getESClient();
    const res = await es.ml.getTrainedModels({ size: 100 });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const models = (res.trained_model_configs ?? []).map((m: any) => ({
      id: m.model_id,
      type: (m.model_type as string) ?? "unknown",
      task: ((m.inference_config as Record<string, unknown>) ? Object.keys(m.inference_config as Record<string, unknown>)[0] : "unknown"),
      createdAt: m.create_time,
      estimatedMemoryUsage: (m.metadata as Record<string, unknown>)?.estimated_heap_memory_usage_bytes,
    }));
    return NextResponse.json(models);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
