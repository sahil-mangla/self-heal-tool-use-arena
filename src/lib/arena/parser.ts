import yaml from "js-yaml";
import { z } from "zod";
import type { JSONSchema, NormalizedTool, NormalizedToolSpec, SpecFormat } from "./types";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

const McpToolSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().default(""),
  inputSchema: z.record(z.unknown()).optional(),
  parameters: z.record(z.unknown()).optional(),
});

const McpSpecSchema = z.object({
  name: z.string().optional().default("custom-mcp-spec"),
  version: z.string().optional().default("1.0.0"),
  description: z.string().optional().default(""),
  tools: z.array(McpToolSchema).min(1),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "custom-spec";
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function resolveRef(root: Record<string, unknown>, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  const parts = ref.slice(2).split("/");
  let cur: unknown = root;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

function dereferenceSchema(
  schema: unknown,
  root: Record<string, unknown>,
  seen = new Set<string>(),
): JSONSchema {
  if (!schema || typeof schema !== "object") {
    return { type: "object", properties: {} };
  }
  const obj = schema as Record<string, unknown>;
  if (typeof obj.$ref === "string") {
    if (seen.has(obj.$ref)) {
      return { type: "object" };
    }
    const nextSeen = new Set(seen);
    nextSeen.add(obj.$ref);
    const resolved = resolveRef(root, obj.$ref);
    return dereferenceSchema(resolved, root, nextSeen);
  }

  const out: JSONSchema = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === "properties" && v && typeof v === "object") {
      const props: Record<string, JSONSchema> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] = dereferenceSchema(pv, root, seen);
      }
      out.properties = props;
    } else if (k === "items" && v && typeof v === "object") {
      out.items = dereferenceSchema(v, root, seen);
    } else {
      out[k] = deepClone(v);
    }
  }
  return out;
}

function parseOpenApiObject(
  doc: Record<string, unknown>,
  raw: string,
  format: SpecFormat,
  idOverride?: string,
): NormalizedToolSpec {
  const info = (doc.info && typeof doc.info === "object"
    ? doc.info
    : {}) as Record<string, unknown>;
  const title = typeof info.title === "string" ? info.title : "OpenAPI Spec";
  const version = typeof info.version === "string" ? info.version : "1.0.0";
  const description = typeof info.description === "string" ? info.description : "";

  const paths = doc.paths;
  if (!paths || typeof paths !== "object") {
    throw new Error("OpenAPI spec is missing a valid 'paths' object.");
  }

  const tools: NormalizedTool[] = [];

  for (const [routePath, pathItem] of Object.entries(paths as Record<string, unknown>)) {
    if (!pathItem || typeof pathItem !== "object") continue;

    for (const [method, operationObj] of Object.entries(pathItem as Record<string, unknown>)) {
      if (!HTTP_METHODS.has(method.toLowerCase())) continue;
      if (!operationObj || typeof operationObj !== "object") continue;

      const op = operationObj as Record<string, unknown>;
      const operationId =
        typeof op.operationId === "string" && op.operationId.trim()
          ? op.operationId.trim()
          : `${method.toLowerCase()}_${routePath.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`;

      const opDesc =
        (typeof op.description === "string" && op.description.trim()) ||
        (typeof op.summary === "string" && op.summary.trim()) ||
        `${method.toUpperCase()} ${routePath}`;

      let inputSchema: JSONSchema = {
        type: "object",
        properties: {},
        additionalProperties: false,
      };

      const reqBody = op.requestBody as Record<string, unknown> | undefined;
      const content = reqBody?.content as Record<string, unknown> | undefined;
      const jsonContent = content?.["application/json"] as Record<string, unknown> | undefined;
      if (jsonContent?.schema) {
        inputSchema = dereferenceSchema(jsonContent.schema, doc);
        if (!inputSchema.type) inputSchema.type = "object";
      }

      // Also merge query/path parameters if present
      if (Array.isArray(op.parameters)) {
        const properties = { ...(inputSchema.properties ?? {}) };
        const required = new Set<string>(inputSchema.required ?? []);
        for (const paramRaw of op.parameters) {
          if (!paramRaw || typeof paramRaw !== "object") continue;
          const p = paramRaw as Record<string, unknown>;
          const pName = typeof p.name === "string" ? p.name : undefined;
          if (!pName || properties[pName]) continue;
          const pSchema = p.schema
            ? dereferenceSchema(p.schema, doc)
            : { type: "string" };
          if (typeof p.description === "string" && !pSchema.description) {
            pSchema.description = p.description;
          }
          properties[pName] = pSchema;
          if (p.required === true) required.add(pName);
        }
        inputSchema = {
          ...inputSchema,
          properties,
          required: Array.from(required),
        };
      }

      tools.push({
        name: operationId,
        description: opDesc,
        inputSchema,
        source: {
          method: method.toUpperCase(),
          path: routePath,
        },
      });
    }
  }

  if (tools.length === 0) {
    throw new Error("OpenAPI spec did not yield any callable operations.");
  }

  return {
    id: idOverride ?? slugify(title),
    title,
    version,
    description,
    format,
    tools,
    raw,
  };
}

function parseMcpObject(
  doc: unknown,
  raw: string,
  idOverride?: string,
): NormalizedToolSpec {
  const parsed = McpSpecSchema.safeParse(doc);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid MCP tool specification: ${details}`);
  }

  const tools: NormalizedTool[] = parsed.data.tools.map((t) => {
    const rawSchema = (t.inputSchema ?? t.parameters ?? {
      type: "object",
      properties: {},
    }) as JSONSchema;
    const inputSchema = deepClone(rawSchema);
    if (!inputSchema.type) inputSchema.type = "object";
    return {
      name: t.name,
      description: t.description || t.name,
      inputSchema,
    };
  });

  return {
    id: idOverride ?? slugify(parsed.data.name),
    title: parsed.data.name,
    version: parsed.data.version,
    description: parsed.data.description,
    format: "mcp-json",
    tools,
    raw,
  };
}

/**
 * Parses an OpenAPI 3.x JSON/YAML string or an MCP tool definitions JSON string
 * into a unified NormalizedToolSpec.
 */
export function parseToolSpec(raw: string, idOverride?: string): NormalizedToolSpec {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Specification input is empty.");
  }

  let parsed: unknown;
  let isJson = false;

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      parsed = JSON.parse(trimmed);
      isJson = true;
    } catch (err) {
      throw new Error(`Invalid JSON specification: ${(err as Error).message}`);
    }
  } else {
    try {
      parsed = yaml.load(trimmed);
    } catch (err) {
      throw new Error(`Invalid YAML specification: ${(err as Error).message}`);
    }
  }

  // Handle raw array of MCP tool objects
  if (Array.isArray(parsed)) {
    return parseMcpObject({ name: "custom-mcp-tools", tools: parsed }, raw, idOverride);
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Specification must be a JSON/YAML object or an array of MCP tools.");
  }

  const doc = parsed as Record<string, unknown>;

  if (typeof doc.openapi === "string" || typeof doc.swagger === "string" || doc.paths) {
    return parseOpenApiObject(
      doc,
      raw,
      isJson ? "openapi-json" : "openapi-yaml",
      idOverride,
    );
  }

  if (Array.isArray(doc.tools)) {
    return parseMcpObject(doc, raw, idOverride);
  }

  throw new Error(
    "Unrecognized spec format. Provide an OpenAPI 3.x JSON/YAML document (with 'paths') or an MCP JSON document (with 'tools').",
  );
}

export function serializeSpecForDisplay(spec: NormalizedToolSpec): string {
  const canonical = {
    name: spec.title,
    version: spec.version,
    description: spec.description,
    tools: spec.tools.map((t) => ({
      name: t.name,
      description: t.description,
      ...(t.source ? { source: t.source } : {}),
      inputSchema: t.inputSchema,
    })),
  };
  return JSON.stringify(canonical, null, 2);
}
