import { NextResponse } from "next/server";
import { z } from "zod";
import {
  DEFAULT_MODELS,
  computeDeltaReport,
  generateAutoPatch,
  generateTasksForSpec,
  parseToolSpec,
  runLiveArenaPhase,
  type ModelConfig,
  type ProviderCredentials,
} from "@/lib/arena";

const RunRequestSchema = z.object({
  rawSpec: z.string().min(10, "Specification text is required."),
  specId: z.string().optional(),
  credentials: z.object({
    openrouter: z.string().optional(),
    openai: z.string().optional(),
    anthropic: z.string().optional(),
    gemini: z.string().optional(),
  }),
  models: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        provider: z.enum(["openrouter", "openai", "anthropic", "gemini", "ollama", "nvidia"]),
        model: z.string().min(1),
      }),
    )
    .min(1)
    .max(3)
    .optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RunRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 },
      );
    }

    const { rawSpec, specId, credentials } = parsed.data;
    const spec = parseToolSpec(rawSpec, specId);
    const tasks = generateTasksForSpec(spec);

    const creds: ProviderCredentials = {
      openrouter: credentials.openrouter?.trim() || undefined,
      openai: credentials.openai?.trim() || undefined,
      anthropic: credentials.anthropic?.trim() || undefined,
      gemini: credentials.gemini?.trim() || undefined,
    };

    // Auto-select compatible default models based on whichever key was supplied
    let models: ModelConfig[] = parsed.data.models ?? [];
    if (models.length === 0) {
      if (creds.openrouter) {
        models = DEFAULT_MODELS;
      } else if (creds.openai) {
        models = [
          { id: "gpt-4o-mini", label: "GPT-4o mini", provider: "openai", model: "gpt-4o-mini" },
        ];
      } else if (creds.anthropic) {
        models = [
          {
            id: "claude-3.5-haiku",
            label: "Claude 3.5 Haiku",
            provider: "anthropic",
            model: "claude-3-5-haiku-latest",
          },
        ];
      } else if (creds.gemini) {
        models = [
          {
            id: "gemini-2.0-flash",
            label: "Gemini 2.0 Flash",
            provider: "gemini",
            model: "gemini-2.0-flash",
          },
        ];
      } else {
        return NextResponse.json(
          { error: "Provide at least one API key (OpenRouter, OpenAI, Anthropic, or Gemini) for a live BYOK run." },
          { status: 400 },
        );
      }
    }

    const before = await runLiveArenaPhase({
      spec,
      tasks,
      models,
      credentials: creds,
      phase: "before",
    });

    const patch = generateAutoPatch(spec, tasks, before.traces);

    const after = await runLiveArenaPhase({
      spec: patch.patchedSpec,
      tasks,
      models,
      credentials: creds,
      phase: "after",
    });

    const delta = computeDeltaReport(before, after, patch);

    return NextResponse.json({
      specId: spec.id,
      specTitle: spec.title,
      mode: "live" as const,
      provider: models[0]?.provider ?? "openrouter",
      recordedAt: after.recordedAt,
      models,
      before,
      after,
      patch,
      delta,
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Unexpected arena run error." },
      { status: 500 },
    );
  }
}
