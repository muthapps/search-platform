import { Client } from "@elastic/elasticsearch";
import { loadConnectionConfig, buildClient } from "./connection";

let client: Client | null = null;

export function getESClient(): Client {
  if (!client) {
    const config = loadConnectionConfig();
    client = config
      ? buildClient(config)
      : new Client({
          node: process.env.ELASTICSEARCH_URL || "http://localhost:9200",
          auth: {
            username: process.env.ELASTICSEARCH_USERNAME || "elastic",
            password: process.env.ELASTICSEARCH_PASSWORD || "changeme",
          },
          tls: { rejectUnauthorized: false },
        });
  }
  return client;
}

/** Call after saving a new connection config so the next request picks it up. */
export function resetESClient(): void {
  client = null;
}

export const INDICES = {
  schemas:         ".platform-schemas",
  rules:           ".platform-rules",
  queryLogs:       ".platform-query-logs",
  providers:       "healthcare-providers",
  ontology:        ".platform-ontology",
  queryTemplates:  ".platform-query-templates",
  pipelines:       ".platform-pipelines",
  personalization: ".platform-personalization",
  signals:         ".platform-signals",
  experiences:     ".platform-experiences",
  experiments:     ".platform-experiments",
} as const;

export async function ensurePlatformIndices(): Promise<void> {
  const es = getESClient();

  const schemaMapping = {
    mappings: {
      properties: {
        id: { type: "keyword" },
        name: { type: "text", fields: { keyword: { type: "keyword" } } },
        indexName: { type: "keyword" },
        domain: { type: "keyword" },
        fields: { type: "object", enabled: false },
        createdAt: { type: "date" },
        updatedAt: { type: "date" },
      },
    },
  };

  const rulesMapping = {
    mappings: {
      properties: {
        id: { type: "keyword" },
        name: { type: "text" },
        schemaId: { type: "keyword" },
        enabled: { type: "boolean" },
        trigger: { type: "keyword" },
        triggerValue: { type: "keyword" },
        action: { type: "keyword" },
        actionValue: { type: "keyword" },
        priority: { type: "integer" },
        createdAt: { type: "date" },
      },
    },
  };

  const queryLogMapping = {
    mappings: {
      properties: {
        query: { type: "text", fields: { keyword: { type: "keyword" } } },
        resultCount: { type: "integer" },
        took: { type: "integer" },
        searchMode: { type: "keyword" },
        timestamp: { type: "date" },
        schemaId: { type: "keyword" },
      },
    },
  };

  const indices = [
    { index: INDICES.schemas, body: schemaMapping },
    { index: INDICES.rules, body: rulesMapping },
    { index: INDICES.queryLogs, body: queryLogMapping },
  ];

  await Promise.all(
    indices.map(async ({ index, body }) => {
      const exists = await es.indices.exists({ index });
      if (!exists) {
        await es.indices.create({ index, ...body });
      }
    })
  );
}

export async function checkConnection(): Promise<boolean> {
  try {
    const es = getESClient();
    await es.ping();
    return true;
  } catch {
    return false;
  }
}
