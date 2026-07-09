import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";
import Anthropic from "@anthropic-ai/sdk";

// Domain heuristics used when AI is unavailable
const DOMAIN_SAMPLES: Record<string, { synonymGroups: { label: string; terms: string[] }[]; stopwords: string[] }> = {
  healthcare: {
    synonymGroups: [
      { label: "Doctor titles", terms: ["doctor", "physician", "md", "do", "clinician", "provider"] },
      { label: "Heart specialists", terms: ["cardiologist", "heart doctor", "cardiac specialist"] },
      { label: "Accepting patients", terms: ["accepting patients", "accepting new patients", "open panel", "taking new patients"] },
      { label: "Insurance / coverage", terms: ["insurance", "coverage", "plan", "payer", "network"] },
      { label: "Primary care", terms: ["primary care", "pcp", "family medicine", "general practitioner", "gp", "internist"] },
      { label: "Mental health", terms: ["psychiatrist", "psychologist", "therapist", "counselor", "behavioral health"] },
      { label: "Emergency", terms: ["emergency", "urgent care", "er", "emergency room", "ed"] },
      { label: "Appointment", terms: ["appointment", "visit", "consultation", "booking", "schedule"] },
    ],
    stopwords: ["the", "a", "an", "and", "or", "of", "in", "at", "for", "with", "by", "to", "is", "are", "was", "were",
      "please", "click", "here", "more", "information", "details", "learn", "read", "view", "see", "find"],
  },
  ecommerce: {
    synonymGroups: [
      { label: "Purchase", terms: ["buy", "purchase", "order", "shop", "get"] },
      { label: "Discount", terms: ["sale", "discount", "deal", "offer", "promo", "promotion"] },
      { label: "Shipping", terms: ["shipping", "delivery", "ship", "deliver", "dispatch"] },
      { label: "Size", terms: ["size", "dimension", "measurement", "fit"] },
      { label: "Color", terms: ["color", "colour", "shade", "hue", "tone"] },
    ],
    stopwords: ["the", "a", "an", "and", "or", "with", "for", "by", "to", "in", "on", "at"],
  },
  web: {
    synonymGroups: [
      { label: "Contact", terms: ["contact", "reach us", "get in touch", "connect"] },
      { label: "About", terms: ["about", "who we are", "our story", "overview"] },
      { label: "Services", terms: ["services", "solutions", "offerings", "products"] },
      { label: "Home", terms: ["home", "homepage", "main page", "landing page"] },
    ],
    stopwords: ["the", "a", "an", "and", "or", "of", "in", "at", "for", "with", "by", "to", "is", "are",
      "click", "here", "read", "more", "learn", "view", "see", "find", "visit", "follow", "join",
      "subscribe", "copyright", "rights", "reserved", "privacy", "policy", "terms", "conditions"],
  },
};

function detectDomain(indexName: string, sampleText: string): string {
  const combined = (indexName + " " + sampleText).toLowerCase();
  if (combined.match(/health|medical|doctor|provider|patient|clinical|hospital|care|pharma|dental|vision/)) return "healthcare";
  if (combined.match(/product|shop|store|cart|price|buy|ecommerce|retail|amazon|ebay/)) return "ecommerce";
  return "web";
}

export async function POST(req: NextRequest) {
  try {
    const { indexName } = await req.json();
    if (!indexName) return NextResponse.json({ error: "indexName required" }, { status: 400 });

    // Sample up to 20 documents from the index to understand the domain
    const es = getESClient();
    let sampleText = "";
    try {
      const sample = await es.search({ index: indexName, size: 20, query: { match_all: {} } });
      sampleText = sample.hits.hits
        .map((h) => {
          const src = h._source as Record<string, unknown>;
          return Object.values(src).filter(v => typeof v === "string").slice(0, 3).join(" ");
        })
        .join(" ")
        .slice(0, 3000);
    } catch {
      // index might not be accessible — proceed with name only
    }

    const domain = detectDomain(indexName, sampleText);
    const apiKey = process.env.ANTHROPIC_API_KEY;

    // If we have an API key, use Claude for smart suggestions
    if (apiKey) {
      const client = new Anthropic({ apiKey });

      const prompt = `You are a search relevance expert. Given the following Elasticsearch index name and sample document text, generate:
1. 8-12 synonym groups relevant to this domain (each group = terms that mean the same thing)
2. 20-30 stopwords that are noise for this domain's search queries

Index name: ${indexName}
Sample content (first 2000 chars): ${sampleText.slice(0, 2000)}

Respond with ONLY valid JSON in this exact format:
{
  "domain": "brief domain description",
  "synonymGroups": [
    { "label": "group name", "terms": ["term1", "term2", "term3"] }
  ],
  "stopwords": ["word1", "word2", "word3"]
}`;

      const msg = await client.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1024,
        messages: [{ role: "user", content: prompt }],
      });

      const text = msg.content[0].type === "text" ? msg.content[0].text : "";
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return NextResponse.json({ ...parsed, source: "ai" });
      }
    }

    // Fallback: return static domain samples
    const fallback = DOMAIN_SAMPLES[domain] ?? DOMAIN_SAMPLES.web;
    return NextResponse.json({ ...fallback, domain, source: "template" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
