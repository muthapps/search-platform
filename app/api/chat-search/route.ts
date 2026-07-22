import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";

const INFERENCE_ENDPOINT = ".anthropic-claude-4.6-sonnet-chat_completion";
const DEFAULT_KEYWORD_INDEX = "web-www-fideliscare-org";
const DEFAULT_SEMANTIC_INDEX = "web-fideliscare-semantic";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface QueryUnderstanding {
  intent: string;
  searchTerms: string[];
  entities: { text: string; type: string }[];
  isConversational: boolean;
}

interface ESDoc {
  _score: number;
  _source: {
    title?: string;
    url?: string;
    domain?: string;
    description?: string;
    body?: string;
    headings?: string | string[];
  };
}

async function callClaudeInference(
  client: ReturnType<typeof getESClient>,
  messages: { role: string; content: string }[]
): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const response = await (client as any).transport.request({
    method: "POST",
    path: `/_inference/chat_completion/${INFERENCE_ENDPOINT}`,
    body: { messages },
  });
  // The inference API returns choices[0].message.content or similar
  const result = response as {
    choices?: { message?: { content?: string } }[];
    content?: string;
    message?: { content?: string };
  };
  if (result?.choices?.[0]?.message?.content) {
    return result.choices[0].message.content;
  }
  if (result?.message?.content) {
    return result.message.content;
  }
  if (result?.content) {
    return result.content;
  }
  throw new Error("Unexpected inference response shape");
}

async function extractQueryUnderstanding(
  client: ReturnType<typeof getESClient>,
  message: string,
  history: ChatMessage[]
): Promise<QueryUnderstanding> {
  const systemPrompt = `You are a search query analyzer. Given a user message (and optional conversation history), extract the following as valid JSON only — no prose, no markdown fences:
{
  "intent": "<brief description of what the user wants>",
  "searchTerms": ["<term1>", "<term2>"],
  "entities": [{"text": "<entity>", "type": "<type e.g. PERSON|ORG|PRODUCT|CONDITION|LOCATION>"}],
  "isConversational": <true|false>
}`;

  const historyText =
    history.length > 0
      ? `\n\nConversation so far:\n${history.map((m) => `${m.role}: ${m.content}`).join("\n")}`
      : "";

  const userContent = `${historyText}\n\nUser message: ${message}`;

  const raw = await callClaudeInference(client, [
    { role: "system", content: systemPrompt },
    { role: "user", content: userContent },
  ]);

  // Strip markdown fences if present
  const cleaned = raw.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();
  return JSON.parse(cleaned) as QueryUnderstanding;
}

function buildKeywordQuery(searchText: string, index: string) {
  return {
    index,
    size: 5,
    query: {
      multi_match: {
        query: searchText,
        fields: ["title^3", "description^2", "headings", "body"],
        type: "best_fields",
        fuzziness: "AUTO",
      },
    },
  };
}

function buildSemanticQuery(searchText: string, index: string) {
  return {
    index,
    size: 5,
    query: {
      semantic: {
        field: "body_semantic",
        query: searchText,
      },
    },
  };
}

function buildHybridQuery(searchText: string, index: string) {
  return {
    index,
    size: 5,
    query: {
      bool: {
        should: [
          {
            multi_match: {
              query: searchText,
              fields: ["title^3", "description^2", "headings", "body"],
              type: "best_fields",
            },
          },
          {
            semantic: {
              field: "body_semantic",
              query: searchText,
            },
          },
        ],
      },
    },
  };
}

async function runSearch(
  client: ReturnType<typeof getESClient>,
  searchText: string,
  mode: string,
  requestedIndex?: string
) {
  const useSemanticIndex =
    mode === "semantic" || mode === "hybrid" || mode === "reranked";
  // Semantic/hybrid modes always need the semantic index regardless of what was requested
  const index = useSemanticIndex
    ? DEFAULT_SEMANTIC_INDEX
    : (requestedIndex || DEFAULT_KEYWORD_INDEX);

  let queryBody;
  if (mode === "semantic" || mode === "reranked") {
    queryBody = buildSemanticQuery(searchText, index);
  } else if (mode === "hybrid") {
    queryBody = buildHybridQuery(searchText, index);
  } else {
    queryBody = buildKeywordQuery(searchText, index);
  }

  const result = await client.search(queryBody);
  return result;
}

async function synthesizeAnswer(
  client: ReturnType<typeof getESClient>,
  userMessage: string,
  history: ChatMessage[],
  docs: ESDoc[]
): Promise<{ answer: string; followUps: string[] }> {
  const top3 = docs.slice(0, 3);
  const context = top3
    .map(
      (doc, i) =>
        `[${i + 1}] Title: ${doc._source.title || "Untitled"}\nDescription: ${doc._source.description || ""}\nURL: ${doc._source.url || ""}`
    )
    .join("\n\n");

  const historyText =
    history.length > 0
      ? `\n\nConversation history:\n${history.map((m) => `${m.role}: ${m.content}`).join("\n")}`
      : "";

  const systemPrompt = `You are a helpful assistant. Answer the user's question using ONLY the provided source documents. Cite sources using [1], [2], [3] notation. Keep your answer under 150 words. After your answer, on a new line write "FOLLOWUPS:" followed by exactly 3 suggested follow-up questions, one per line, each prefixed with "- ".`;

  const userContent = `${historyText}\n\nUser question: ${userMessage}\n\nSource documents:\n${context}`;

  const raw = await callClaudeInference(client, [
    { role: "system", content: systemPrompt },
    { role: "user", content: userContent },
  ]);

  const followupsMarker = raw.indexOf("FOLLOWUPS:");
  let answer = raw;
  let followUps: string[] = [];

  if (followupsMarker !== -1) {
    answer = raw.slice(0, followupsMarker).trim();
    const followupsText = raw.slice(followupsMarker + "FOLLOWUPS:".length);
    followUps = followupsText
      .split("\n")
      .map((line) => line.replace(/^-\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 3);
  }

  return { answer, followUps };
}

function buildFallbackAnswer(docs: ESDoc[]): {
  answer: string;
  followUps: string[];
} {
  const lines = docs
    .slice(0, 3)
    .map(
      (doc, i) =>
        `[${i + 1}] ${doc._source.title || "Untitled"} — ${doc._source.url || ""}`
    )
    .join("\n");
  return {
    answer: `Here are the most relevant pages:\n${lines}`,
    followUps: [],
  };
}

export async function POST(request: NextRequest) {
  const start = Date.now();

  let body: {
    message: string;
    history?: ChatMessage[];
    index?: string;
    mode?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { message, history = [], index: requestedIndex, mode = "keyword" } = body;

  if (!message || typeof message !== "string") {
    return NextResponse.json(
      { error: "message is required" },
      { status: 400 }
    );
  }

  const client = getESClient();

  // Step 1: Query understanding via Claude inference
  let queryUnderstanding: QueryUnderstanding;
  let claudeAvailable = true;

  try {
    queryUnderstanding = await extractQueryUnderstanding(
      client,
      message,
      history
    );
  } catch (err) {
    console.warn("Claude inference unavailable for query understanding:", err);
    claudeAvailable = false;
    queryUnderstanding = {
      intent: "keyword search",
      searchTerms: [message],
      entities: [],
      isConversational: false,
    };
  }

  const searchText =
    queryUnderstanding.searchTerms.length > 0
      ? queryUnderstanding.searchTerms.join(" ")
      : message;

  // Step 2: Run ES search
  let searchResult;
  try {
    searchResult = await runSearch(client, searchText, mode, requestedIndex);
  } catch (err) {
    console.error("Elasticsearch search failed:", err);
    return NextResponse.json(
      { error: "Search failed", details: String(err) },
      { status: 500 }
    );
  }

  const hits = (searchResult.hits?.hits || []) as ESDoc[];
  const took = searchResult.took || Date.now() - start;

  const sources = hits.slice(0, 3).map((hit, i) => ({
    title: hit._source.title || "Untitled",
    url: hit._source.url || "",
    domain: hit._source.domain || "",
    snippet: hit._source.description || "",
    rank: i + 1,
  }));

  // Step 3: Synthesize answer
  let answer: string;
  let followUps: string[];

  if (claudeAvailable && hits.length > 0) {
    try {
      const synthesis = await synthesizeAnswer(client, message, history, hits);
      answer = synthesis.answer;
      followUps = synthesis.followUps;
    } catch (err) {
      console.warn("Claude inference unavailable for synthesis:", err);
      const fallback = buildFallbackAnswer(hits);
      answer = fallback.answer;
      followUps = fallback.followUps;
    }
  } else if (hits.length > 0) {
    const fallback = buildFallbackAnswer(hits);
    answer = fallback.answer;
    followUps = fallback.followUps;
  } else {
    answer = "No relevant results were found for your query.";
    followUps = [];
  }

  return NextResponse.json({
    answer,
    sources,
    searchTerms: queryUnderstanding.searchTerms,
    intent: queryUnderstanding.intent,
    entities: queryUnderstanding.entities,
    followUps,
    mode,
    took,
  });
}
