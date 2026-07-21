// ── Field & Schema Types ────────────────────────────────────────────────────

export type FieldType =
  | "text"
  | "keyword"
  | "semantic_text"
  | "date"
  | "integer"
  | "float"
  | "boolean"
  | "geo_point"
  | "nested"
  | "dense_vector"
  | "sparse_vector";

export interface FieldDefinition {
  name: string;
  type: FieldType;
  label: string;
  description?: string;
  searchable: boolean;
  filterable: boolean;
  sortable: boolean;
  displayInResults: boolean;
  boost?: number;
  analyzer?: string;
  inferenceId?: string; // for semantic_text fields
  dims?: number; // for dense_vector
}

export interface IndexSchema {
  id: string;
  name: string; // display name
  indexName: string; // ES index name
  domain: string;
  fields: FieldDefinition[];
  settings?: Record<string, unknown>; // custom analyzers, tokenizers, index settings
  createdAt: string;
  updatedAt: string;
}

// ── Search Types ────────────────────────────────────────────────────────────

export type SearchMode = "keyword" | "semantic" | "hybrid" | "reranked";

export interface FacetConfig {
  field: string;
  label: string;
  type: "terms" | "range" | "date_range" | "geo_distance";
  size?: number;
  order?: "count" | "alpha";
}

export interface SearchConfig {
  schemaId: string;
  searchFields: string[];
  facets: FacetConfig[];
  defaultSort: { field: string; order: "asc" | "desc" };
  hitsPerPage: number;
  searchMode: SearchMode;
  highlightFields: string[];
}

export interface SearchRequest {
  query: string;
  filters: Record<string, string | string[] | RangeFilter>;
  page: number;
  hitsPerPage: number;
  sort?: { field: string; order: "asc" | "desc" };
  searchMode: SearchMode;
  schemaId: string;
}

export interface RangeFilter {
  gte?: number | string;
  lte?: number | string;
}

export interface SearchHit {
  id: string;
  score: number;
  source: Record<string, unknown>;
  highlight?: Record<string, string[]>;
}

export interface FacetBucket {
  key: string;
  count: number;
}

export interface FacetResult {
  field: string;
  label: string;
  type: FacetConfig["type"];
  buckets: FacetBucket[];
}

export interface SearchResponse {
  hits: SearchHit[];
  total: number;
  took: number;
  facets: FacetResult[];
  query: string;
  searchMode: SearchMode;
}

// ── Provider Domain Types ───────────────────────────────────────────────────

export interface Provider {
  id: string;
  npi: string;
  firstName: string;
  lastName: string;
  fullName: string;
  specialty: string[];
  subSpecialty?: string[];
  credentials: string; // MD, DO, NP, PA, etc.
  gender?: "male" | "female" | "nonbinary";
  languages?: string[];
  location: {
    address: string;
    city: string;
    state: string;
    zip: string;
    coordinates?: { lat: number; lon: number };
  };
  practice: {
    name: string;
    phone: string;
    website?: string;
  };
  insuranceAccepted: string[];
  acceptingNewPatients: boolean;
  telehealth: boolean;
  rating?: number;
  reviewCount?: number;
  boardCertified: boolean;
  hospitalAffiliations?: string[];
  education?: { degree: string; institution: string; year: number }[];
  bio?: string;
}

// ── Business Rules Types ────────────────────────────────────────────────────

export type RuleAction = "pin" | "boost" | "demote" | "bury" | "filter";
export type RuleTrigger = "query_match" | "filter_match" | "always";

export interface BusinessRule {
  id: string;
  name: string;
  schemaId: string;
  enabled: boolean;
  trigger: RuleTrigger;
  triggerValue?: string;
  action: RuleAction;
  actionValue: string | number;
  priority: number;
  createdAt: string;
}

// ── Onboarding Types ────────────────────────────────────────────────────────

export type OnboardingStep = "upload" | "schema" | "strategy" | "index" | "done";

export interface OnboardingSession {
  id: string;
  step: OnboardingStep;
  fileName?: string;
  detectedSchema?: FieldDefinition[];
  strategy?: SearchMode;
  targetIndex?: string;
  recordCount?: number;
  createdAt: string;
}

// ── Analytics Types ─────────────────────────────────────────────────────────

export interface QueryLog {
  query: string;
  resultCount: number;
  took: number;
  searchMode: SearchMode;
  timestamp: string;
  schemaId: string;
}

// ── Embedding / Inference ────────────────────────────────────────────────────
export type InferenceTaskType = "text_embedding" | "sparse_embedding" | "rerank" | "completion";
export type InferenceService = "elasticsearch" | "openai" | "cohere" | "hugging_face" | "azureopenai" | "anthropic";

export interface InferenceEndpoint {
  inference_id: string;
  task_type: InferenceTaskType;
  service: InferenceService;
  service_settings: Record<string, unknown>;
  task_settings?: Record<string, unknown>;
}

// ── Ontology ─────────────────────────────────────────────────────────────────
export interface SynonymGroup {
  id: string;
  label?: string;
  terms: string[];
  normalized?: string;
  bidirectional?: boolean;
  enabled?: boolean;
  notes?: string;
}

export interface StopwordList {
  id: string;
  name: string;
  words: string[];
  enabled?: boolean;
}

export interface OntologyConfig {
  id: string;
  indexName: string;
  synonymGroups: SynonymGroup[];
  stopwordLists: StopwordList[];
  updatedAt: string;
}

// ── Query Templates ──────────────────────────────────────────────────────────
export interface QueryParam {
  name: string;
  type: "string" | "integer" | "float" | "boolean";
  required?: boolean;
  defaultValue?: string;
  description?: string;
}

export interface QueryTemplate {
  id: string;
  name: string;
  description?: string;
  indexName: string;
  body: unknown;
  params?: QueryParam[];
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
}

// ── Search Pipeline ───────────────────────────────────────────────────────────
export type PipelineStageType =
  | "query_rewrite"
  | "synonym_expand"
  | "filter_inject"
  | "boost_function"
  | "rerank"
  | "result_filter"
  | "custom";

export interface PipelineStage {
  id: string;
  type: PipelineStageType;
  name: string;
  enabled: boolean;
  config: Record<string, unknown>;
}

export interface SearchPipeline {
  id: string;
  name: string;
  description?: string;
  indexName: string;
  stages: PipelineStage[];
  active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// ── Personalization / LTR ─────────────────────────────────────────────────────
export type SignalType = "click" | "impression" | "conversion" | "skip" | "bookmark";

export interface SignalConfig {
  signalType: SignalType;
  enabled: boolean;
  weight: number;
  decayDays: number;
}

export interface LTRFeature {
  id: string;
  name: string;
  type: "field_value" | "query_score" | "signal_count" | "match_count" | "decay" | "custom_script";
  weight?: number;
  params?: Record<string, unknown>;
  config?: Record<string, unknown>;
}

export interface PersonalizationConfig {
  id: string;
  indexName: string;
  signals: SignalConfig[];
  features: LTRFeature[];
  updatedAt: string;
}

export interface Experiment {
  id: string;
  name: string;
  indexName: string;
  description?: string;
  trafficSplit?: number;
  variants: { id: string; name: string; pipelineId?: string; trafficPercent: number; description: string; config?: Record<string, unknown> }[];
  status: "draft" | "running" | "paused" | "concluded" | "completed";
  createdAt: string;
}

// ── Search Experience ─────────────────────────────────────────────────────────
export interface ResultCardConfig {
  id?: string;
  type?: "standard" | "compact" | "rich";
  title?: string;
  subtitle?: string;
  badge?: string;
  image?: string;
  fields?: { key: string; label: string; format?: "number" | "date" | "array" | "boolean" }[];
  showScore?: boolean;
  titleField?: string;
  subtitleField?: string;
  descriptionField?: string;
  badgeFields?: string[];
  metaFields?: string[];
  linkField?: string;
}

export interface ExperienceConfig {
  id: string;
  name: string;
  indexName: string;
  layout?: "grid" | "list" | "table";
  pageSize?: number;
  showFilters?: boolean;
  showSort?: boolean;
  resultCard?: ResultCardConfig;
  facets?: { field: string; label: string; type: "terms" | "range" }[];
  defaultSort?: { field: string; order: "asc" | "desc" } | null;
  hitsPerPage?: number;
  defaultSearchMode?: SearchMode;
  highlightFields?: string[];
  placeholder?: string;
  createdAt?: string;
  updatedAt?: string;
}
