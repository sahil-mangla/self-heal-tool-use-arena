import { buildHeatmap, computePassRates, computeSchemaHash } from "./classifier";
import { validateToolCall } from "./validator";
import type {
  ArenaRun,
  LLMProvider,
  ModelConfig,
  NormalizedTool,
  NormalizedToolSpec,
  TestTask,
  ToolCallEmitted,
  TraceResult,
} from "./types";

export interface ProviderCredentials {
  openrouter?: string;
  openai?: string;
  anthropic?: string;
  gemini?: string;
  nvidia?: string;
  ollamaBaseUrl?: string;
}

export const DEFAULT_MODELS: ModelConfig[] = [
  {
    id: "gpt-4o-mini",
    label: "GPT-4o mini",
    provider: "openrouter",
    model: "openai/gpt-4o-mini",
  },
  {
    id: "claude-3.5-haiku",
    label: "Claude 3.5 Haiku",
    provider: "openrouter",
    model: "anthropic/claude-3.5-haiku",
  },
  {
    id: "gemini-2.0-flash",
    label: "Gemini 2.0 Flash",
    provider: "openrouter",
    model: "google/gemini-2.0-flash-001",
  },
];

function resolveApiKey(provider: LLMProvider, creds: ProviderCredentials): string | undefined {
  switch (provider) {
    case "openrouter":
      return creds.openrouter;
    case "openai":
      return creds.openai;
    case "anthropic":
      return creds.anthropic;
    case "gemini":
      return creds.gemini;
    case "nvidia":
      return creds.nvidia;
    case "ollama":
      return "local";
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 5,
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if ((res.status === 429 || res.status === 502 || res.status === 503) && attempt < maxRetries) {
      attempt += 1;
      const retryAfter = Number(res.headers.get("retry-after"));
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : Math.min(30000, 2500 * Math.pow(2, attempt - 1));
      await new Promise((r) => setTimeout(r, delayMs));
      continue;
    }
    return res;
  }
}

async function callOpenAiCompatible(
  endpoint: string,
  apiKey: string,
  model: string,
  tools: NormalizedTool[],
  prompt: string,
  extraHeaders: Record<string, string> = {},
): Promise<ToolCallEmitted | null> {
  const start = Date.now();
  const res = await fetchWithRetry(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You are a precise API tool-calling assistant. Call the single most appropriate tool using strictly the provided schema.",
        },
        { role: "user", content: prompt },
      ],
      tools: tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      })),
      tool_choice: "auto",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    choices?: {
      message?: {
        content?: string;
        tool_calls?: { function?: { name?: string; arguments?: string } }[];
      };
    }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const msg = data.choices?.[0]?.message;
  const tc = msg?.tool_calls?.[0]?.function;
  if (!tc?.name) return null;

  let args: Record<string, unknown> = {};
  try {
    args = tc.arguments ? (JSON.parse(tc.arguments) as Record<string, unknown>) : {};
  } catch {
    args = {};
  }

  return {
    toolName: tc.name,
    arguments: args,
    rawText: msg?.content ?? undefined,
    latencyMs: Date.now() - start,
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  tools: NormalizedTool[],
  prompt: string,
): Promise<ToolCallEmitted | null> {
  const start = Date.now();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      temperature: 0,
      system:
        "You are a precise API tool-calling assistant. Call the single most appropriate tool using strictly the provided schema.",
      messages: [{ role: "user", content: prompt }],
      tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema,
      })),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Anthropic HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    content?: { type: string; name?: string; input?: Record<string, unknown>; text?: string }[];
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  const toolUse = data.content?.find((c) => c.type === "tool_use");
  if (!toolUse?.name) return null;

  return {
    toolName: toolUse.name,
    arguments: toolUse.input ?? {},
    latencyMs: Date.now() - start,
    inputTokens: data.usage?.input_tokens,
    outputTokens: data.usage?.output_tokens,
  };
}

async function callGemini(
  apiKey: string,
  model: string,
  tools: NormalizedTool[],
  prompt: string,
): Promise<ToolCallEmitted | null> {
  const start = Date.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      tools: [
        {
          functionDeclarations: tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          })),
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    candidates?: {
      content?: {
        parts?: { functionCall?: { name?: string; args?: Record<string, unknown> } }[];
      };
    }[];
  };

  const fnCall = data.candidates?.[0]?.content?.parts?.find((p) => p.functionCall)?.functionCall;
  if (!fnCall?.name) return null;

  return {
    toolName: fnCall.name,
    arguments: fnCall.args ?? {},
    latencyMs: Date.now() - start,
  };
}

async function callOllama(
  baseUrl: string,
  model: string,
  tools: NormalizedTool[],
  prompt: string,
): Promise<ToolCallEmitted | null> {
  const start = Date.now();
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/api/chat`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      options: { temperature: 0 },
      messages: [
        {
          role: "system",
          content:
            "You are a precise API tool-calling assistant. Call the single most appropriate tool using strictly the provided schema.",
        },
        { role: "user", content: prompt },
      ],
      tools: tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema,
        },
      })),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Ollama HTTP ${res.status}: ${body.slice(0, 240)}`);
  }

  const data = (await res.json()) as {
    message?: {
      content?: string;
      tool_calls?: {
        function?: {
          name?: string;
          arguments?: Record<string, unknown> | string;
        };
      }[];
    };
    prompt_eval_count?: number;
    eval_count?: number;
  };

  const tc = data.message?.tool_calls?.[0]?.function;
  if (!tc?.name) return null;

  let args: Record<string, unknown> = {};
  if (typeof tc.arguments === "string") {
    try {
      args = JSON.parse(tc.arguments) as Record<string, unknown>;
    } catch {
      args = {};
    }
  } else if (tc.arguments && typeof tc.arguments === "object") {
    args = tc.arguments;
  }

  return {
    toolName: tc.name,
    arguments: args,
    rawText: data.message?.content ?? undefined,
    latencyMs: Date.now() - start,
    inputTokens: data.prompt_eval_count,
    outputTokens: data.eval_count,
  };
}

export async function invokeModelForToolCall(
  modelConfig: ModelConfig,
  creds: ProviderCredentials,
  tools: NormalizedTool[],
  prompt: string,
): Promise<ToolCallEmitted | null> {
  if (modelConfig.provider === "ollama") {
    return callOllama(
      creds.ollamaBaseUrl ?? "http://127.0.0.1:11434",
      modelConfig.model,
      tools,
      prompt,
    );
  }

  const apiKey = resolveApiKey(modelConfig.provider, creds);
  if (!apiKey) {
    throw new Error(`Missing API key for provider '${modelConfig.provider}'.`);
  }

  switch (modelConfig.provider) {
    case "openrouter":
      return callOpenAiCompatible(
        "https://openrouter.ai/api/v1/chat/completions",
        apiKey,
        modelConfig.model,
        tools,
        prompt,
        { "HTTP-Referer": "https://self-heal-tool-use-arena.vercel.app" },
      );
    case "openai":
      return callOpenAiCompatible(
        "https://api.openai.com/v1/chat/completions",
        apiKey,
        modelConfig.model,
        tools,
        prompt,
      );
    case "nvidia":
      return callOpenAiCompatible(
        "https://integrate.api.nvidia.com/v1/chat/completions",
        apiKey,
        modelConfig.model,
        tools,
        prompt,
      );
    case "anthropic":
      return callAnthropic(apiKey, modelConfig.model, tools, prompt);
    case "gemini":
      return callGemini(apiKey, modelConfig.model, tools, prompt);
  }
}

export interface RunArenaOptions {
  spec: NormalizedToolSpec;
  tasks: TestTask[];
  models: ModelConfig[];
  credentials: ProviderCredentials;
  phase: "before" | "after";
  delayMs?: number;
  /** When true, performs at most 1 bounded retry using structured validation errors. */
  withRetry?: boolean;
  onTrace?: (trace: TraceResult) => void;
}

export async function runLiveArenaPhase(opts: RunArenaOptions): Promise<ArenaRun> {
  const { spec, tasks, models, credentials, phase, delayMs = 0, withRetry = false, onTrace } = opts;
  const traces: TraceResult[] = [];

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i]!;
    if (i > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const rowResults = await Promise.all(
      models.map(async (m) => {
        try {
          const call = await invokeModelForToolCall(m, credentials, spec.tools, task.prompt);
          const firstTrace = validateToolCall(task, m.id, spec.tools, call);
          if (
            !withRetry ||
            firstTrace.passed ||
            !firstTrace.call ||
            !firstTrace.structuredErrors?.length
          ) {
            return { ...firstTrace, attempts: 1 };
          }

          const retryPrompt = `${task.prompt}\n\nPrevious tool call failed validation with structured errors:\n${JSON.stringify(firstTrace.structuredErrors, null, 2)}\n\nPlease call the tool again fixing only those errors.`;
          const retryCall = await invokeModelForToolCall(m, credentials, spec.tools, retryPrompt);
          const mergedCall: ToolCallEmitted | null = retryCall
            ? {
                ...retryCall,
                latencyMs: firstTrace.call.latencyMs + retryCall.latencyMs,
                inputTokens:
                  (firstTrace.call.inputTokens ?? 0) + (retryCall.inputTokens ?? 0) || undefined,
                outputTokens:
                  (firstTrace.call.outputTokens ?? 0) + (retryCall.outputTokens ?? 0) || undefined,
              }
            : null;
          const retryTrace = validateToolCall(task, m.id, spec.tools, mergedCall);
          return { ...retryTrace, attempts: 2 };
        } catch (err) {
          return {
            ...validateToolCall(task, m.id, spec.tools, null, (err as Error).message),
            attempts: 1,
          };
        }
      }),
    );

    for (const r of rowResults) {
      traces.push(r);
      onTrace?.(r);
    }
  }

  const modelIds = models.map((m) => m.id);
  const { passRates, overallPassRate } = computePassRates(modelIds, traces);
  const heatmap = buildHeatmap(modelIds, traces);

  return {
    specId: spec.id,
    specTitle: spec.title,
    phase,
    mode: "live",
    recordedAt: new Date().toISOString(),
    schemaVersion: spec.version,
    schemaHash: computeSchemaHash(spec.tools),
    models,
    tasks,
    traces,
    passRates,
    overallPassRate,
    heatmap,
  };
}
