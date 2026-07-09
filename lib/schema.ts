import { getESClient, INDICES } from "./elasticsearch";
import type { IndexSchema, FieldDefinition, FieldType } from "@/types";

// Build a schema from live ES mappings
export async function schemaFromMappings(indexName: string): Promise<IndexSchema> {
  const es = getESClient();
  const resp = await es.indices.getMapping({ index: indexName });
  const mappings = Object.values(resp)[0]?.mappings?.properties ?? {};

  const fields: FieldDefinition[] = [];

  function flattenProps(props: Record<string, unknown>, prefix = "") {
    for (const [key, val] of Object.entries(props)) {
      const fieldPath = prefix ? `${prefix}.${key}` : key;
      const def = val as Record<string, unknown>;
      const esType = (def.type as string) ?? "object";

      if (esType === "object" && def.properties) {
        flattenProps(def.properties as Record<string, unknown>, fieldPath);
        continue;
      }

      let type: FieldType = "keyword";
      if (esType === "text") type = "text";
      else if (esType === "keyword") type = "keyword";
      else if (esType === "semantic_text") type = "semantic_text";
      else if (esType === "integer" || esType === "long" || esType === "short") type = "integer";
      else if (esType === "float" || esType === "double") type = "float";
      else if (esType === "boolean") type = "boolean";
      else if (esType === "date") type = "date";
      else if (esType === "geo_point") type = "geo_point";
      else if (esType === "dense_vector") type = "dense_vector";
      else continue;

      fields.push({
        name: fieldPath,
        type,
        label: fieldPath
          .replace(/\./g, " › ")
          .replace(/_/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
        searchable: type === "text" || type === "semantic_text",
        filterable: type === "keyword" || type === "boolean",
        sortable: type === "keyword" || type === "integer" || type === "float" || type === "date",
        displayInResults: true,
        boost: type === "text" ? 1 : undefined,
        analyzer: type === "text" ? ((def.analyzer as string) ?? "standard") : undefined,
      });
    }
  }

  flattenProps(mappings as Record<string, unknown>);

  return {
    id: indexName,
    name: indexName,
    indexName,
    domain: "general",
    fields,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function listSchemas(): Promise<IndexSchema[]> {
  const es = getESClient();
  try {
    const res = await es.search({
      index: INDICES.schemas,
      size: 100,
      sort: [{ updatedAt: { order: "desc" } }],
    });
    return (res.hits.hits as Array<{ _source: IndexSchema }>).map(
      (h) => h._source
    );
  } catch {
    return [];
  }
}

export async function getSchema(id: string): Promise<IndexSchema | null> {
  const es = getESClient();
  try {
    const res = await es.get({ index: INDICES.schemas, id });
    return res._source as IndexSchema;
  } catch {
    return null;
  }
}

export async function saveSchema(schema: IndexSchema): Promise<void> {
  const es = getESClient();
  schema.updatedAt = new Date().toISOString();
  await es.index({
    index: INDICES.schemas,
    id: schema.id,
    document: schema,
    refresh: true,
  });
}

export async function deleteSchema(id: string): Promise<void> {
  const es = getESClient();
  await es.delete({ index: INDICES.schemas, id, refresh: true });
}

export async function applySchemaToIndex(schema: IndexSchema): Promise<void> {
  const es = getESClient();
  const mappings = buildMappingsFromSchema(schema);

  const exists = await es.indices.exists({ index: schema.indexName });
  if (exists) {
    // For existing indices: close → apply settings → open → put mappings
    if (schema.settings && Object.keys(schema.settings).length > 0) {
      await es.indices.close({ index: schema.indexName });
      await es.indices.putSettings({ index: schema.indexName, settings: schema.settings as Record<string, unknown> });
      await es.indices.open({ index: schema.indexName });
    }
    await es.indices.putMapping({ index: schema.indexName, ...mappings.mappings });
  } else {
    const body: Record<string, unknown> = { ...mappings };
    if (schema.settings && Object.keys(schema.settings).length > 0) {
      body.settings = schema.settings;
    }
    await es.indices.create({ index: schema.indexName, ...body });
  }
}

function buildMappingsFromSchema(schema: IndexSchema) {
  const properties: Record<string, unknown> = {};

  for (const field of schema.fields) {
    switch (field.type) {
      case "text":
        properties[field.name] = {
          type: "text",
          analyzer: field.analyzer || "standard",
          fields: { keyword: { type: "keyword", ignore_above: 256 } },
        };
        break;
      case "semantic_text":
        properties[field.name] = {
          type: "semantic_text",
          ...(field.inferenceId ? { inference_id: field.inferenceId } : {}),
        };
        break;
      case "keyword":
        properties[field.name] = { type: "keyword" };
        break;
      case "date":
        properties[field.name] = {
          type: "date",
          format: "strict_date_optional_time||epoch_millis",
        };
        break;
      case "integer":
        properties[field.name] = { type: "integer" };
        break;
      case "float":
        properties[field.name] = { type: "float" };
        break;
      case "boolean":
        properties[field.name] = { type: "boolean" };
        break;
      case "geo_point":
        properties[field.name] = { type: "geo_point" };
        break;
      case "dense_vector":
        properties[field.name] = {
          type: "dense_vector",
          dims: field.dims || 768,
          index: true,
          similarity: "cosine",
        };
        break;
      case "nested":
        properties[field.name] = { type: "nested" };
        break;
      default:
        properties[field.name] = { type: "keyword" };
    }
  }

  return { mappings: { properties } };
}

// ── Schema Detection from Sample Data ──────────────────────────────────────

export function detectSchemaFromSample(
  records: Record<string, unknown>[]
): FieldDefinition[] {
  if (records.length === 0) return [];

  const sample = records.slice(0, 50);
  const allKeys = Array.from(new Set(sample.flatMap((r) => Object.keys(r))));
  const fields: FieldDefinition[] = [];

  for (const key of allKeys) {
    const values = sample
      .map((r) => r[key])
      .filter((v) => v !== null && v !== undefined && v !== "");

    if (values.length === 0) continue;

    const type = inferFieldType(key, values);
    fields.push({
      name: key,
      type,
      label: toLabel(key),
      searchable: ["text", "semantic_text", "keyword"].includes(type),
      filterable: ["keyword", "boolean", "integer", "float"].includes(type),
      sortable: ["keyword", "integer", "float", "date"].includes(type),
      displayInResults: true,
      boost: type === "text" ? 1 : undefined,
    });
  }

  return fields;
}

function inferFieldType(key: string, values: unknown[]): FieldDefinition["type"] {
  const keyLower = key.toLowerCase();

  // Geo patterns
  if (keyLower === "location" || keyLower === "coordinates") return "geo_point";
  if (keyLower.includes("lat") && keyLower.includes("lon")) return "geo_point";

  // Date patterns
  if (
    keyLower.includes("date") ||
    keyLower.includes("_at") ||
    keyLower.includes("time")
  ) {
    const sample = values[0];
    if (typeof sample === "string" && !isNaN(Date.parse(sample))) return "date";
  }

  const sample = values[0];
  if (typeof sample === "boolean") return "boolean";
  if (typeof sample === "number") {
    return Number.isInteger(sample) ? "integer" : "float";
  }
  if (Array.isArray(sample)) return "keyword"; // arrays of keywords

  if (typeof sample === "string") {
    // Long text heuristic
    const avgLen =
      (values as string[]).reduce((s, v) => s + String(v).length, 0) /
      values.length;
    if (avgLen > 80) return "text";

    // Cardinality heuristic — low cardinality = keyword
    const unique = new Set(values.map(String));
    const cardinality = unique.size / values.length;
    if (cardinality < 0.3 || unique.size <= 20) return "keyword";

    return "text";
  }

  return "keyword";
}

function toLabel(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}
