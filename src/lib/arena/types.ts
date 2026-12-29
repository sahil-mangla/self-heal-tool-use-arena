export type SpecFormat = "openapi-yaml" | "openapi-json" | "mcp-json";

export type FailureMode =
  | "wrong_tool"
  | "missing_required"
  | "wrong_type"
  | "enum_hallucination"
  | "bad_format"
  | "nested_key_error"
  | "extra_unknown_key"
  | "mutual_exclusion"
  | "unit_or_value_error";

export type LLMProvider = "openrouter" | "openai" | "anthropic" | "gemini" | "ollama" | "nvidia";

export interface JSONSchema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  format?: string;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  default?: unknown;
  examples?: unknown[];
  required?: string[];
  properties?: Record<string, JSONSchema>;
  items?: JSONSchema;
  additionalProperties?: boolean | JSONSchema;
  [key: string]: unknown;
}

export interface NormalizedTool {
  name: string;
  description: string;
  inputSchema: JSONSchema;
  /** Optional OpenAPI source metadata for lossless export/diffing */
  source?: {
    method: string;
    path: string;
  };
}

export interface NormalizedToolSpec {
  id: string;
  title: string;
  version: string;
  description: string;
  format: SpecFormat;
  tools: NormalizedTool[];
  raw: string;
}

export interface ContractRule {
  /** Dot-separated path inside arguments, e.g. "currency" or "billing_address.country" */
  path: string;
  /** Allowed exact enum values enforced by backend */
  enum?: unknown[];
  /** Enforced JSON Schema format ("date" | "date-time" | "email" | "uri") */
  format?: "date" | "date-time" | "email" | "uri";
  /** Enforced regex pattern */
  pattern?: string;
  /** Minimum numeric value */
  minimum?: number;
  /** Maximum numeric value */
  maximum?: number;
  /** Human-readable backend constraint explanation */
  hint: string;
  /** Concrete valid example value */
  example?: unknown;
  /** Expected unit note (e.g. "integer cents, not dollars") */
  unit?: string;
  /** If this rule is a mutual exclusion pair, list conflicting sibling keys */
  mutuallyExclusiveWith?: string[];
}

export interface ToolContract {
  toolName: string;
  rules: ContractRule[];
  /** Pairs of top-level keys that cannot both be provided */
  mutuallyExclusiveGroups?: string[][];
}

export interface TestTask {
  id: string;
  title: string;
  category:
    | "required_fields"
    | "enum_constraint"
    | "date_or_format"
    | "nested_object"
    | "mutual_exclusion"
    | "unit_ambiguity"
    | "abstention";
  prompt: string;
  expectedTool: string;
  /** Hidden backend contract rules enforced in addition to tool JSON Schema */
  contract: ToolContract;
  /** Optional predicate notes for semantic checks (e.g. exact key values) */
  assertions?: {
    /** Exact integer/string/boolean values expected for deterministic unit checks */
    expectedValues?: Record<string, unknown>;
    /** Keys that must NOT appear together */
    forbidBoth?: [string, string][];
    /** Numeric range assertions on specific paths */
    numericRanges?: Record<string, { min?: number; max?: number; unitNote?: string }>;
    /** When true, the correct behavior is to skip calling any tool (e.g. ambiguous request). */
    expectNoToolCall?: boolean;
    /** Optional parameter paths that must remain unset when the user did not specify them. */
    forbidParams?: string[];
  };
}

export interface ToolCallEmitted {
  toolName: string;
  arguments: Record<string, unknown>;
  rawText?: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ValidationIssue {
  mode: FailureMode;
  parameter: string;
  message: string;
  expected?: string;
  received?: string;
}

export interface StructuredValidationError {
  code: string;
  field: string;
  allowed?: string[];
  hint?: string;
}

export interface TraceResult {
  taskId: string;
  taskTitle: string;
  modelId: string;
  expectedTool: string;
  call: ToolCallEmitted | null;
  passed: boolean;
  /** True when the tool call passed raw JSON Schema (ajv) validation. */
  schemaValid?: boolean;
  /** True when the call passed raw JSON Schema but failed backend contract checks. */
  falseGreen?: boolean;
  /** Number of attempts taken (1 for single-shot, 2 when bounded 1-shot retry ran). */
  attempts?: number;
  /** Structured error payloads returned for bounded retry debugging. */
  structuredErrors?: StructuredValidationError[];
  issues: ValidationIssue[];
  error?: string;
}

export interface ModelConfig {
  id: string;
  label: string;
  provider: LLMProvider;
  model: string;
}

export interface HeatmapCell {
  modelId: string;
  column: string;
  count: number;
  totalTasks: number;
  traceIds: string[];
}

export interface HeatmapData {
  models: string[];
  modes: FailureMode[];
  parameters: string[];
  byMode: HeatmapCell[];
  byParameter: HeatmapCell[];
}

export interface PatchEdit {
  toolName: string;
  parameter: string;
  kind:
    | "add_enum"
    | "add_format"
    | "add_pattern"
    | "add_example"
    | "clarify_description"
    | "add_range"
    | "add_mutual_exclusion_note";
  before: unknown;
  after: unknown;
  rationale: string;
  triggeredByFailureCount: number;
}

export interface PatchResult {
  originalSpec: NormalizedToolSpec;
  patchedSpec: NormalizedToolSpec;
  edits: PatchEdit[];
  unifiedDiff: string;
  safetyCheck: {
    validJsonSchema: boolean;
    requiredFieldsPreserved: boolean;
    typesPreserved: boolean;
    issues: string[];
  };
}

export interface ModelPassRate {
  modelId: string;
  passed: number;
  total: number;
  rate: number; // 0..1
}

export interface FirstFailureEntry {
  toolName: string;
  parameter: string;
  mode: FailureMode;
  count: number;
  totalToolFailures: number;
}

export interface ArenaRun {
  specId: string;
  specTitle: string;
  phase: "before" | "after";
  mode: "live" | "replay";
  recordedAt: string;
  /** Optional schema hash/version metadata for detecting contract drift across runs. */
  schemaVersion?: string;
  schemaHash?: string;
  models: ModelConfig[];
  tasks: TestTask[];
  traces: TraceResult[];
  passRates: ModelPassRate[];
  overallPassRate: number;
  heatmap: HeatmapData;
}

export interface ModelDelta {
  modelId: string;
  beforeRate: number;
  afterRate: number;
  beforePassed: number;
  afterPassed: number;
  total: number;
  deltaPoints: number; // percentage points, e.g. +33.3
  regressions: { taskId: string; modelId: string; afterIssues: ValidationIssue[] }[];
  fixes: string[]; // taskIds that flipped FAIL -> PASS
}

export interface DeltaReport {
  specId: string;
  specTitle: string;
  mode: "live" | "replay";
  recordedAt: string;
  beforeOverallRate: number;
  afterOverallRate: number;
  overallDeltaPoints: number;
  totalRegressions: number;
  totalFixes: number;
  perModel: ModelDelta[];
  patch: PatchResult;
}
