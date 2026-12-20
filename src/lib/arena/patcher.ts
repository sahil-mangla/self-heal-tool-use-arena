import { createTwoFilesPatch } from "diff";
import { clusterFailures } from "./classifier";
import { serializeSpecForDisplay } from "./parser";
import { verifyJsonSchemaSyntax } from "./validator";
import type {
  ContractRule,
  JSONSchema,
  NormalizedToolSpec,
  PatchEdit,
  PatchResult,
  TestTask,
  TraceResult,
} from "./types";

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getPropertySchema(root: JSONSchema, dotPath: string): JSONSchema | null {
  const parts = dotPath.split(".");
  let cur: JSONSchema | undefined = root;
  for (const part of parts) {
    if (!cur?.properties || !(part in cur.properties)) return null;
    cur = cur.properties[part];
  }
  return cur ?? null;
}

function collectRequiredPaths(schema: JSONSchema, prefix = ""): string[] {
  const out: string[] = [];
  if (Array.isArray(schema.required)) {
    for (const req of schema.required) {
      out.push(prefix ? `${prefix}.${req}` : req);
    }
  }
  if (schema.properties) {
    for (const [k, v] of Object.entries(schema.properties)) {
      const nextPrefix = prefix ? `${prefix}.${k}` : k;
      if (v.type === "object" || v.properties) {
        out.push(...collectRequiredPaths(v, nextPrefix));
      }
    }
  }
  return out;
}

function collectPropertyTypes(schema: JSONSchema, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  if (schema.properties) {
    for (const [k, v] of Object.entries(schema.properties)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (v.type !== undefined) {
        out.set(path, Array.isArray(v.type) ? v.type.sort().join("|") : v.type);
      }
      if (v.type === "object" || v.properties) {
        for (const [childPath, childType] of collectPropertyTypes(v, path)) {
          out.set(childPath, childType);
        }
      }
    }
  }
  return out;
}

function findContractRulesForTool(tasks: TestTask[], toolName: string): Map<string, ContractRule> {
  const map = new Map<string, ContractRule>();
  for (const task of tasks) {
    if (task.expectedTool !== toolName) continue;
    for (const rule of task.contract.rules) {
      if (!map.has(rule.path)) {
        map.set(rule.path, rule);
      }
    }
  }
  return map;
}

function findMutualExclusionPairs(tasks: TestTask[], toolName: string): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const task of tasks) {
    if (task.expectedTool !== toolName) continue;
    const pairs = [
      ...(task.contract.mutuallyExclusiveGroups ?? []),
      ...(task.assertions?.forbidBoth ?? []),
    ];
    for (const pair of pairs) {
      const key = [...pair].sort().join("+");
      if (!seen.has(key)) {
        seen.add(key);
        out.push(pair);
      }
    }
  }
  return out;
}

function appendHint(current: string | undefined, addition: string): string {
  const base = (current ?? "").trim();
  if (!base) return addition;
  if (base.toLowerCase().includes(addition.toLowerCase())) return base;
  return base.endsWith(".") ? `${base} ${addition}` : `${base}. ${addition}`;
}

/**
 * Generates a minimal, safe auto-patch for a spec based on observed failure clusters.
 * Guardrails:
 * - Never removes required fields
 * - Never weakens or removes property types
 * - Never sets additionalProperties to true to silence unknown keys
 * - Verifies every patched tool schema compiles cleanly with ajv
 */
export function generateAutoPatch(
  originalSpec: NormalizedToolSpec,
  tasks: TestTask[],
  traces: TraceResult[],
): PatchResult {
  const patchedSpec = deepClone(originalSpec);
  const clusters = clusterFailures(traces);
  const edits: PatchEdit[] = [];
  const appliedKeys = new Set<string>();

  const recordEdit = (edit: PatchEdit) => {
    const key = `${edit.toolName}::${edit.parameter}::${edit.kind}`;
    if (appliedKeys.has(key)) return;
    appliedKeys.add(key);
    edits.push(edit);
  };

  for (const cluster of clusters) {
    const tool = patchedSpec.tools.find((t) => t.name === cluster.toolName);
    if (!tool) continue;

    // Handle mutual exclusion failures by clarifying both sibling parameters
    if (cluster.mode === "mutual_exclusion") {
      const pairs = findMutualExclusionPairs(tasks, tool.name);
      for (const pair of pairs) {
        for (const key of pair) {
          const others = pair.filter((p) => p !== key);
          const prop = getPropertySchema(tool.inputSchema, key);
          if (!prop) continue;
          const note = `Mutually exclusive with ${others.map((o) => `'${o}'`).join(", ")} — provide only one.`;
          const before = prop.description;
          const after = appendHint(before, note);
          if (before !== after) {
            prop.description = after;
            recordEdit({
              toolName: tool.name,
              parameter: key,
              kind: "add_mutual_exclusion_note",
              before,
              after,
              rationale: `Clarifies '${key}' cannot be combined with '${others.join(", ")}' (${cluster.count} failure${cluster.count === 1 ? "" : "s"}).`,
              triggeredByFailureCount: cluster.count,
            });
          }
        }
      }
      continue;
    }

    // Handle extra_unknown_key on root or nested object by strengthening description of valid siblings
    if (cluster.mode === "extra_unknown_key" || cluster.mode === "nested_key_error") {
      const ruleMap = findContractRulesForTool(tasks, tool.name);
      const parts = cluster.parameter.split(".");
      const parentPath = parts.length > 1 ? parts.slice(0, -1).join(".") : "";
      const targetSchema = parentPath
        ? getPropertySchema(tool.inputSchema, parentPath)
        : tool.inputSchema;

      if (targetSchema?.properties) {
        const requiredList = targetSchema.required ?? [];
        const allowedKeys = Object.keys(targetSchema.properties);
        const note = `Exact keys only: ${allowedKeys.map((k) => `'${k}'`).join(", ")}${requiredList.length ? ` (required: ${requiredList.join(", ")})` : ""}.`;
        const before = targetSchema.description;
        const after = appendHint(before, note);
        if (before !== after) {
          targetSchema.description = after;
          recordEdit({
            toolName: tool.name,
            parameter: parentPath || "$root",
            kind: "clarify_description",
            before,
            after,
            rationale: `Prevents hallucinated/missing keys by listing exact allowed properties (${cluster.count} failure${cluster.count === 1 ? "" : "s"}).`,
            triggeredByFailureCount: cluster.count,
          });
        }
      }

      // Also patch nested contract rules if the failure touched a nested path
      for (const [rulePath, rule] of ruleMap.entries()) {
        if (parentPath && rulePath.startsWith(`${parentPath}.`)) {
          applyRuleToSchema(tool.name, tool.inputSchema, rule, cluster.count, recordEdit);
        }
      }
      continue;
    }

    // Handle direct parameter failures using matching contract rules
    const ruleMap = findContractRulesForTool(tasks, tool.name);
    const rule = ruleMap.get(cluster.parameter);
    if (rule) {
      applyRuleToSchema(tool.name, tool.inputSchema, rule, cluster.count, recordEdit);
      continue;
    }

    // Fallback: if no explicit contract rule exists (e.g. custom pasted spec), enrich description for missing_required or wrong_type
    const prop = getPropertySchema(tool.inputSchema, cluster.parameter);
    if (prop) {
      if (cluster.mode === "missing_required") {
        const before = prop.description;
        const after = appendHint(before, `REQUIRED parameter (must always be provided).`);
        if (before !== after) {
          prop.description = after;
          recordEdit({
            toolName: tool.name,
            parameter: cluster.parameter,
            kind: "clarify_description",
            before,
            after,
            rationale: `Marks '${cluster.parameter}' as strictly required after ${cluster.count} omission(s).`,
            triggeredByFailureCount: cluster.count,
          });
        }
      } else if (cluster.mode === "wrong_type" && prop.type) {
        const typeStr = Array.isArray(prop.type) ? prop.type.join(" | ") : prop.type;
        const before = prop.description;
        const after = appendHint(before, `Must be JSON type '${typeStr}'.`);
        if (before !== after) {
          prop.description = after;
          recordEdit({
            toolName: tool.name,
            parameter: cluster.parameter,
            kind: "clarify_description",
            before,
            after,
            rationale: `Reinforces expected type '${typeStr}' after ${cluster.count} type error(s).`,
            triggeredByFailureCount: cluster.count,
          });
        }
      }
    }
  }

  // Safety check: ensure valid JSON Schema, required fields preserved, types preserved
  const safetyIssues: string[] = [];
  let validJsonSchema = true;
  let requiredFieldsPreserved = true;
  let typesPreserved = true;

  for (const origTool of originalSpec.tools) {
    const patchedTool = patchedSpec.tools.find((t) => t.name === origTool.name);
    if (!patchedTool) {
      safetyIssues.push(`Tool '${origTool.name}' was unexpectedly removed.`);
      validJsonSchema = false;
      continue;
    }

    const schemaErr = verifyJsonSchemaSyntax(patchedTool.inputSchema);
    if (schemaErr) {
      safetyIssues.push(`Tool '${origTool.name}' patched schema invalid: ${schemaErr}`);
      validJsonSchema = false;
    }

    const origReq = new Set(collectRequiredPaths(origTool.inputSchema));
    const patchedReq = new Set(collectRequiredPaths(patchedTool.inputSchema));
    for (const r of origReq) {
      if (!patchedReq.has(r)) {
        safetyIssues.push(`Required field '${origTool.name}.${r}' was stripped.`);
        requiredFieldsPreserved = false;
      }
    }

    const origTypes = collectPropertyTypes(origTool.inputSchema);
    const patchedTypes = collectPropertyTypes(patchedTool.inputSchema);
    for (const [path, origType] of origTypes) {
      const nextType = patchedTypes.get(path);
      if (nextType !== origType) {
        safetyIssues.push(
          `Type changed on '${origTool.name}.${path}': ${origType} -> ${nextType ?? "removed"}.`,
        );
        typesPreserved = false;
      }
    }
  }

  const beforeText = serializeSpecForDisplay(originalSpec);
  const afterText = serializeSpecForDisplay(patchedSpec);
  const unifiedDiff = createTwoFilesPatch(
    `${originalSpec.id}.before.json`,
    `${originalSpec.id}.patched.json`,
    beforeText,
    afterText,
    "Original messy schema",
    "Auto-patched schema",
    { context: 3 },
  );

  return {
    originalSpec,
    patchedSpec,
    edits,
    unifiedDiff,
    safetyCheck: {
      validJsonSchema,
      requiredFieldsPreserved,
      typesPreserved,
      issues: safetyIssues,
    },
  };
}

function applyRuleToSchema(
  toolName: string,
  rootSchema: JSONSchema,
  rule: ContractRule,
  failureCount: number,
  recordEdit: (edit: PatchEdit) => void,
): void {
  const prop = getPropertySchema(rootSchema, rule.path);
  if (!prop) return;

  if (rule.enum && rule.enum.length > 0 && !prop.enum) {
    prop.enum = [...rule.enum];
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_enum",
      before: undefined,
      after: rule.enum,
      rationale: `Constrains '${rule.path}' to exact backend enum values [${rule.enum.join(", ")}].`,
      triggeredByFailureCount: failureCount,
    });
  }

  if (rule.format && !prop.format) {
    prop.format = rule.format;
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_format",
      before: undefined,
      after: rule.format,
      rationale: `Adds explicit JSON Schema format '${rule.format}' to prevent formatting errors.`,
      triggeredByFailureCount: failureCount,
    });
  }

  if (rule.pattern && !prop.pattern) {
    prop.pattern = rule.pattern;
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_pattern",
      before: undefined,
      after: rule.pattern,
      rationale: `Adds regex pattern /${rule.pattern}/ for strict backend validation.`,
      triggeredByFailureCount: failureCount,
    });
  }

  if (rule.minimum !== undefined && prop.minimum === undefined) {
    prop.minimum = rule.minimum;
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_range",
      before: undefined,
      after: { minimum: rule.minimum },
      rationale: `Adds minimum=${rule.minimum} to enforce valid value/unit bounds.`,
      triggeredByFailureCount: failureCount,
    });
  }

  if (rule.maximum !== undefined && prop.maximum === undefined) {
    prop.maximum = rule.maximum;
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_range",
      before: undefined,
      after: { maximum: rule.maximum },
      rationale: `Adds maximum=${rule.maximum} to enforce valid value/unit bounds.`,
      triggeredByFailureCount: failureCount,
    });
  }

  if (rule.example !== undefined && (!prop.examples || prop.examples.length === 0)) {
    prop.examples = [rule.example];
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "add_example",
      before: undefined,
      after: [rule.example],
      rationale: `Adds concrete example ${JSON.stringify(rule.example)} to disambiguate input format.`,
      triggeredByFailureCount: failureCount,
    });
  }

  const hintParts = [rule.hint];
  if (rule.unit && !rule.hint.toLowerCase().includes(rule.unit.toLowerCase())) {
    hintParts.push(`Unit: ${rule.unit}.`);
  }
  const combinedHint = hintParts.join(" ");
  const beforeDesc = prop.description;
  const afterDesc = appendHint(beforeDesc, combinedHint);
  if (beforeDesc !== afterDesc) {
    prop.description = afterDesc;
    recordEdit({
      toolName,
      parameter: rule.path,
      kind: "clarify_description",
      before: beforeDesc,
      after: afterDesc,
      rationale: `Clarifies '${rule.path}': ${rule.hint}`,
      triggeredByFailureCount: failureCount,
    });
  }
}
