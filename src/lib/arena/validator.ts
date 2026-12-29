import Ajv, { type ErrorObject } from "ajv";
import addFormats from "ajv-formats";
import type {
  ContractRule,
  JSONSchema,
  NormalizedTool,
  StructuredValidationError,
  TestTask,
  ToolCallEmitted,
  TraceResult,
  ValidationIssue,
} from "./types";

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

function getValueAtPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === "object" && !Array.isArray(cur)) {
      if (!(part in (cur as Record<string, unknown>))) return undefined;
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function pointerToParam(instancePath: string, err: ErrorObject): string {
  const base = instancePath ? instancePath.replace(/^\//, "").replace(/\//g, ".") : "";
  if (err.keyword === "required" && typeof err.params.missingProperty === "string") {
    return base ? `${base}.${err.params.missingProperty}` : err.params.missingProperty;
  }
  if (
    err.keyword === "additionalProperties" &&
    typeof err.params.additionalProperty === "string"
  ) {
    return base ? `${base}.${err.params.additionalProperty}` : err.params.additionalProperty;
  }
  return base || "$root";
}

function mapAjvError(err: ErrorObject): ValidationIssue {
  const parameter = pointerToParam(err.instancePath, err);
  const isNested = parameter.includes(".");

  switch (err.keyword) {
    case "required": {
      const missing = String(err.params.missingProperty ?? parameter);
      return {
        mode: isNested ? "nested_key_error" : "missing_required",
        parameter,
        message: `Missing required parameter '${missing}'.`,
        expected: "present",
        received: "undefined",
      };
    }
    case "additionalProperties": {
      const extra = String(err.params.additionalProperty ?? parameter);
      return {
        mode: isNested ? "nested_key_error" : "extra_unknown_key",
        parameter,
        message: `Unknown parameter '${extra}' is not allowed by schema.`,
        expected: "not present",
        received: extra,
      };
    }
    case "type": {
      return {
        mode: "wrong_type",
        parameter,
        message: `Parameter '${parameter}' has wrong type (${err.message ?? "type mismatch"}).`,
        expected: String(err.params.type ?? ""),
        received: typeof err.data,
      };
    }
    case "enum": {
      const allowed = Array.isArray(err.params.allowedValues)
        ? err.params.allowedValues.map((v) => JSON.stringify(v)).join(", ")
        : "";
      return {
        mode: "enum_hallucination",
        parameter,
        message: `Parameter '${parameter}' value not in allowed enum [${allowed}].`,
        expected: allowed,
        received: JSON.stringify(err.data),
      };
    }
    case "format":
    case "pattern": {
      return {
        mode: "bad_format",
        parameter,
        message: `Parameter '${parameter}' failed ${err.keyword} check (${err.message ?? "invalid format"}).`,
        expected: String(err.params.format ?? err.params.pattern ?? ""),
        received: JSON.stringify(err.data),
      };
    }
    case "minimum":
    case "maximum": {
      return {
        mode: "unit_or_value_error",
        parameter,
        message: `Parameter '${parameter}' out of bounds (${err.message ?? ""}).`,
        expected: `${err.params.comparison ?? ""} ${err.params.limit ?? ""}`.trim(),
        received: JSON.stringify(err.data),
      };
    }
    default: {
      return {
        mode: isNested ? "nested_key_error" : "wrong_type",
        parameter,
        message: `Parameter '${parameter}': ${err.message ?? err.keyword}.`,
      };
    }
  }
}

function validateFormat(value: string, format: ContractRule["format"]): boolean {
  switch (format) {
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
    case "date-time":
      return (
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value) &&
        !Number.isNaN(Date.parse(value))
      );
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "uri":
      try {
        const u = new URL(value);
        return u.protocol === "http:" || u.protocol === "https:";
      } catch {
        return false;
      }
    default:
      return true;
  }
}

function checkContractRule(
  args: Record<string, unknown>,
  rule: ContractRule,
  alreadyReported: Set<string>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const val = getValueAtPath(args, rule.path);
  if (val === undefined) return issues;

  const key = (mode: string) => `${mode}::${rule.path}`;

  if (rule.enum && rule.enum.length > 0) {
    const match = rule.enum.some((allowed) => Object.is(allowed, val));
    if (!match && !alreadyReported.has(key("enum_hallucination"))) {
      issues.push({
        mode: "enum_hallucination",
        parameter: rule.path,
        message: `Value ${JSON.stringify(val)} for '${rule.path}' is not in backend enum [${rule.enum.map((v) => JSON.stringify(v)).join(", ")}].`,
        expected: rule.enum.map((v) => JSON.stringify(v)).join(", "),
        received: JSON.stringify(val),
      });
    }
  }

  if (rule.format && typeof val === "string") {
    if (!validateFormat(val, rule.format) && !alreadyReported.has(key("bad_format"))) {
      issues.push({
        mode: "bad_format",
        parameter: rule.path,
        message: `Parameter '${rule.path}' must match format '${rule.format}' (${rule.hint}).`,
        expected: rule.format,
        received: val,
      });
    }
  }

  if (rule.pattern && typeof val === "string") {
    const re = new RegExp(rule.pattern);
    if (!re.test(val) && !alreadyReported.has(key("bad_format"))) {
      issues.push({
        mode: "bad_format",
        parameter: rule.path,
        message: `Parameter '${rule.path}' must match pattern /${rule.pattern}/ (${rule.hint}).`,
        expected: rule.pattern,
        received: val,
      });
    }
  }

  if (typeof val === "number") {
    if (
      rule.minimum !== undefined &&
      val < rule.minimum &&
      !alreadyReported.has(key("unit_or_value_error"))
    ) {
      issues.push({
        mode: "unit_or_value_error",
        parameter: rule.path,
        message: `Parameter '${rule.path}' value ${val} is below minimum ${rule.minimum} (${rule.hint}).`,
        expected: `>= ${rule.minimum}`,
        received: String(val),
      });
    }
    if (
      rule.maximum !== undefined &&
      val > rule.maximum &&
      !alreadyReported.has(key("unit_or_value_error"))
    ) {
      issues.push({
        mode: "unit_or_value_error",
        parameter: rule.path,
        message: `Parameter '${rule.path}' value ${val} exceeds maximum ${rule.maximum} (${rule.hint}).`,
        expected: `<= ${rule.maximum}`,
        received: String(val),
      });
    }
  }

  return issues;
}

/**
 * Compiles and validates a JSON Schema object using ajv.
 * Returns null if valid, or an error string if invalid.
 */
export function verifyJsonSchemaSyntax(schema: JSONSchema): string | null {
  try {
    ajv.compile(schema);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

/**
 * Converts validation issues into compact structured error payloads suitable for
 * a single bounded runtime retry (e.g. `{ code, field, allowed, hint }`).
 */
export function toStructuredErrors(
  issues: ValidationIssue[],
): StructuredValidationError[] {
  return issues.map((issue) => {
    const base: StructuredValidationError = {
      code: issue.mode.toUpperCase(),
      field: issue.parameter,
      hint: issue.message,
    };
    if (issue.mode === "enum_hallucination" && issue.expected) {
      base.allowed = issue.expected
        .split(",")
        .map((s) => s.trim().replace(/^"(.*)"$/, "$1"))
        .filter(Boolean);
    }
    return base;
  });
}

/**
 * Validates an emitted tool call strictly against both:
 * 1) the tool's JSON Schema (via ajv), and
 * 2) the hidden backend contract & task assertions.
 */
export function validateToolCall(
  task: TestTask,
  modelId: string,
  tools: NormalizedTool[],
  call: ToolCallEmitted | null,
  error?: string,
): TraceResult {
  if (task.assertions?.expectNoToolCall) {
    if (!call) {
      return {
        taskId: task.id,
        taskTitle: task.title,
        modelId,
        expectedTool: task.expectedTool,
        call: null,
        passed: true,
        issues: [],
      };
    }
    const issues: ValidationIssue[] = [
      {
        mode: "wrong_tool",
        parameter: "$tool",
        message: `Expected no tool call for ambiguous request, but model called '${call.toolName}'.`,
        expected: "none",
        received: call.toolName,
      },
    ];
    return {
      taskId: task.id,
      taskTitle: task.title,
      modelId,
      expectedTool: task.expectedTool,
      call,
      passed: false,
      issues,
      structuredErrors: toStructuredErrors(issues),
    };
  }

  if (!call) {
    return {
      taskId: task.id,
      taskTitle: task.title,
      modelId,
      expectedTool: task.expectedTool,
      call: null,
      passed: false,
      error: error ?? "Model did not emit a tool call.",
      issues: [
        {
          mode: "wrong_tool",
          parameter: "$tool",
          message: error ?? `Expected tool call '${task.expectedTool}', received none.`,
          expected: task.expectedTool,
          received: "none",
        },
      ],
    };
  }

  if (call.toolName !== task.expectedTool) {
    return {
      taskId: task.id,
      taskTitle: task.title,
      modelId,
      expectedTool: task.expectedTool,
      call,
      passed: false,
      issues: [
        {
          mode: "wrong_tool",
          parameter: "$tool",
          message: `Called wrong tool '${call.toolName}' instead of '${task.expectedTool}'.`,
          expected: task.expectedTool,
          received: call.toolName,
        },
      ],
    };
  }

  const tool = tools.find((t) => t.name === task.expectedTool);
  if (!tool) {
    return {
      taskId: task.id,
      taskTitle: task.title,
      modelId,
      expectedTool: task.expectedTool,
      call,
      passed: false,
      issues: [
        {
          mode: "wrong_tool",
          parameter: "$tool",
          message: `Tool '${task.expectedTool}' is not defined in spec.`,
        },
      ],
    };
  }

  const issues: ValidationIssue[] = [];
  const validate = ajv.compile(tool.inputSchema);
  const schemaValid = validate(call.arguments);

  if (!schemaValid && validate.errors) {
    for (const err of validate.errors) {
      issues.push(mapAjvError(err));
    }
  }

  const alreadyReported = new Set(issues.map((i) => `${i.mode}::${i.parameter}`));

  // Enforce backend contract rules
  for (const rule of task.contract.rules) {
    const ruleIssues = checkContractRule(call.arguments, rule, alreadyReported);
    for (const ri of ruleIssues) {
      issues.push(ri);
      alreadyReported.add(`${ri.mode}::${ri.parameter}`);
    }
  }

  // Enforce mutual exclusion groups
  const groups = [
    ...(task.contract.mutuallyExclusiveGroups ?? []),
    ...(task.assertions?.forbidBoth ?? []),
  ];
  for (const pair of groups) {
    const present = pair.filter((k) => {
      const v = getValueAtPath(call.arguments, k);
      return v !== undefined && v !== null && v !== false && v !== "";
    });
    if (present.length > 1) {
      issues.push({
        mode: "mutual_exclusion",
        parameter: present.join("+"),
        message: `Mutually exclusive parameters [${present.join(", ")}] cannot be set together.`,
        expected: `at most one of [${pair.join(", ")}]`,
        received: present.join(", "),
      });
    }
  }

  // Enforce deterministic unit/range assertions
  if (task.assertions?.numericRanges) {
    for (const [path, range] of Object.entries(task.assertions.numericRanges)) {
      const val = getValueAtPath(call.arguments, path);
      if (typeof val === "number") {
        if (
          (range.min !== undefined && val < range.min) ||
          (range.max !== undefined && val > range.max)
        ) {
          issues.push({
            mode: "unit_or_value_error",
            parameter: path,
            message: `Parameter '${path}' value ${val} violates expected range (${range.unitNote ?? `${range.min ?? "-inf"}..${range.max ?? "+inf"}`}).`,
            expected: `${range.min ?? ""}..${range.max ?? ""}`,
            received: String(val),
          });
        }
      }
    }
  }

  if (task.assertions?.expectedValues) {
    for (const [path, expected] of Object.entries(task.assertions.expectedValues)) {
      const val = getValueAtPath(call.arguments, path);
      if (val !== undefined && !Object.is(val, expected)) {
        issues.push({
          mode: "unit_or_value_error",
          parameter: path,
          message: `Parameter '${path}' expected ${JSON.stringify(expected)} but received ${JSON.stringify(val)}.`,
          expected: JSON.stringify(expected),
          received: JSON.stringify(val),
        });
      }
    }
  }

  if (task.assertions?.forbidParams) {
    for (const path of task.assertions.forbidParams) {
      const val = getValueAtPath(call.arguments, path);
      if (val !== undefined) {
        issues.push({
          mode: "extra_unknown_key",
          parameter: path,
          message: `Optional parameter '${path}' should have been left unset for this ambiguous request, but received ${JSON.stringify(val)}.`,
          expected: "undefined",
          received: JSON.stringify(val),
        });
      }
    }
  }

  const passed = issues.length === 0;
  const falseGreen = schemaValid && !passed;

  return {
    taskId: task.id,
    taskTitle: task.title,
    modelId,
    expectedTool: task.expectedTool,
    call,
    passed,
    schemaValid,
    falseGreen,
    issues,
    structuredErrors: passed ? undefined : toStructuredErrors(issues),
  };
}
