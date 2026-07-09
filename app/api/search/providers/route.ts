import { NextRequest, NextResponse } from "next/server";
import { getESClient } from "@/lib/elasticsearch";
import { executeSearch } from "@/lib/search";
import { getSchema, listSchemas } from "@/lib/schema";
import { ensurePlatformIndices } from "@/lib/elasticsearch";
import type { SearchRequest, IndexSchema } from "@/types";

// Hardcoded provider schema for the healthcare domain
// In a full implementation this would come from the schema store
const PROVIDER_SCHEMA: IndexSchema = {
  id: "healthcare-providers",
  name: "Healthcare Providers",
  indexName: "healthcare-providers",
  domain: "healthcare",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  fields: [
    { name: "fullName", type: "text", label: "Full Name", searchable: true, filterable: false, sortable: true, displayInResults: true, boost: 3 },
    { name: "firstName", type: "text", label: "First Name", searchable: true, filterable: false, sortable: false, displayInResults: true, boost: 2 },
    { name: "lastName", type: "text", label: "Last Name", searchable: true, filterable: false, sortable: false, displayInResults: true, boost: 2 },
    { name: "specialty", type: "keyword", label: "Specialty", searchable: true, filterable: true, sortable: false, displayInResults: true },
    { name: "credentials", type: "keyword", label: "Credentials", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "gender", type: "keyword", label: "Gender", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "languages", type: "keyword", label: "Languages", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "location.city", type: "keyword", label: "City", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "location.state", type: "keyword", label: "State", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "insuranceAccepted", type: "keyword", label: "Insurance", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "acceptingNewPatients", type: "boolean", label: "Accepting New Patients", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "telehealth", type: "boolean", label: "Telehealth", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "boardCertified", type: "boolean", label: "Board Certified", searchable: false, filterable: true, sortable: false, displayInResults: true },
    { name: "rating", type: "float", label: "Rating", searchable: false, filterable: false, sortable: true, displayInResults: true },
    { name: "bio", type: "text", label: "Bio", searchable: true, filterable: false, sortable: false, displayInResults: true, boost: 1 },
  ],
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as Partial<SearchRequest>;

    const searchReq: SearchRequest = {
      query: body.query || "*",
      filters: body.filters || {},
      page: body.page || 1,
      hitsPerPage: body.hitsPerPage || 10,
      sort: body.sort,
      searchMode: body.searchMode || "keyword",
      schemaId: "healthcare-providers",
    };

    // Try to load from schema store; fall back to hardcoded
    let schema = PROVIDER_SCHEMA;
    try {
      await ensurePlatformIndices();
      const stored = await getSchema("healthcare-providers");
      if (stored && stored.fields.length > 0) schema = stored;
    } catch {
      // use default
    }

    const result = await executeSearch(searchReq, schema);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
