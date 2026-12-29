import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_MODELS,
  computeDeltaReport,
  formatMarkdownReport,
  generateAutoPatch,
  generateTasksForSpec,
  parseToolSpec,
  runLiveArenaPhase,
  type ModelConfig,
  type ProviderCredentials,
} from "../lib/arena";

const SPEC_FILES: Record<string, string> = {
  "billing-openapi": "specs/billing-openapi.yaml",
  "github-mcp": "specs/github-mcp.json",
  "calendar-booking": "specs/calendar-booking.json",
  "deploy-ops-openapi": "specs/deploy-ops-openapi.yaml",
};

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function getCredentials(): ProviderCredentials {
  return {
    openrouter: process.env.OPENROUTER_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    anthropic: process.env.ANTHROPIC_API_KEY,
    gemini: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY,
    nvidia: process.env.NVIDIA_API_KEY,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434",
  };
}

function shortModelId(fullModel: string): string {
  const afterSlash = fullModel.includes("/") ? fullModel.split("/").pop()! : fullModel;
  return afterSlash.replace(/:free$/, "");
}

function resolveModels(): ModelConfig[] {
  const provider = readArg("--provider") ?? "openrouter";
  const modelsArg = readArg("--models");

  if (provider === "ollama") {
    const names = (modelsArg ?? "qwen3.5:9b")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return names.map((name) => ({
      id: name,
      label: `Ollama · ${name}`,
      provider: "ollama",
      model: name,
    }));
  }

  if ((provider === "openrouter" || provider === "nvidia") && modelsArg) {
    const names = modelsArg
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return names.map((full) => ({
      id: shortModelId(full),
      label: shortModelId(full),
      provider: provider as "openrouter" | "nvidia",
      model: full,
    }));
  }

  return DEFAULT_MODELS;
}

async function main(): Promise<void> {
  const specArg = readArg("--spec") ?? "billing-openapi";
  const provider = readArg("--provider") ?? "openrouter";
  const delayMs = Number(readArg("--delay-ms") ?? "0") || 0;
  const recordFixture = process.argv.includes("--record");
  const dryRun = process.argv.includes("--dry-run");
  const withRetry = process.argv.includes("--with-retry");
  const models = resolveModels();

  const resolvedPath = SPEC_FILES[specArg]
    ? path.resolve(process.cwd(), SPEC_FILES[specArg])
    : path.resolve(process.cwd(), specArg);

  if (!fs.existsSync(resolvedPath)) {
    console.error(`Spec file not found: ${resolvedPath}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(resolvedPath, "utf-8");
  const spec = parseToolSpec(raw, SPEC_FILES[specArg] ? specArg : undefined);
  const tasks = generateTasksForSpec(spec);

  console.log(`\nSelf-Healing Tool-Use Arena CLI`);
  console.log(`Spec: ${spec.title} (${spec.id}) — ${spec.tools.length} tools, ${tasks.length} tasks`);
  console.log(`Provider: ${provider} | Models: ${models.map((m) => m.id).join(", ")}`);

  if (dryRun) {
    console.log(`\n[dry-run] Parsed tools:`);
    for (const t of spec.tools) {
      const req = t.inputSchema.required?.join(", ") || "none";
      console.log(`  - ${t.name} (required: ${req})`);
    }
    console.log(`[dry-run] Tasks:`);
    for (const task of tasks) {
      console.log(`  - [${task.id}] (${task.category}) ${task.title}`);
    }
    return;
  }

  const creds = getCredentials();
  if (provider === "openrouter" && !creds.openrouter) {
    console.error(
      `\nError: OPENROUTER_API_KEY is not set. Export OPENROUTER_API_KEY, pass --provider ollama/nvidia --models <m1,m2,m3>, or use --dry-run.`,
    );
    process.exit(1);
  }
  if (provider === "nvidia" && !creds.nvidia) {
    console.error(`\nError: NVIDIA_API_KEY is not set.`);
    process.exit(1);
  }

  console.log(`\nPhase 1/3: Running ${models.length} model(s) on original messy schema...`);
  const before = await runLiveArenaPhase({
    spec,
    tasks,
    models,
    credentials: creds,
    phase: "before",
    delayMs,
    withRetry,
    onTrace: (t) => {
      const attemptTag = t.attempts && t.attempts > 1 ? ` [attempts=${t.attempts}]` : "";
      console.log(
        `  [${t.passed ? "PASS" : "FAIL"}] ${t.taskId} | ${t.modelId}${attemptTag}${t.passed ? "" : ` (${t.issues.map((i) => `${i.mode}:${i.parameter}`).join(", ")})`}`,
      );
    },
  });

  console.log(`\nPhase 2/3: Generating safe auto-patch schema diff...`);
  const patch = generateAutoPatch(spec, tasks, before.traces);
  console.log(`  Generated ${patch.edits.length} edits.`);
  console.log(
    `  Safety check: valid=${patch.safetyCheck.validJsonSchema}, requiredPreserved=${patch.safetyCheck.requiredFieldsPreserved}, typesPreserved=${patch.safetyCheck.typesPreserved}`,
  );

  console.log(`\nPhase 3/3: Re-running exact same ${tasks.length} tasks on patched schema...`);
  const after = await runLiveArenaPhase({
    spec: patch.patchedSpec,
    tasks,
    models,
    credentials: creds,
    phase: "after",
    delayMs,
    onTrace: (t) => {
      console.log(
        `  [${t.passed ? "PASS" : "FAIL"}] ${t.taskId} | ${t.modelId}${t.passed ? "" : ` (${t.issues.map((i) => `${i.mode}:${i.parameter}`).join(", ")})`}`,
      );
    },
  });

  const delta = computeDeltaReport(before, after, patch);
  const reportMd = formatMarkdownReport(delta);
  console.log(`\n${reportMd}`);

  if (recordFixture) {
    const outDir = path.resolve(process.cwd(), "src/lib/fixtures");
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, `${spec.id}.json`);
    const fixture = {
      specId: spec.id,
      specTitle: spec.title,
      mode: "replay" as const,
      provider,
      recordedAt: after.recordedAt,
      models,
      before,
      after,
      patch,
      delta,
    };
    fs.writeFileSync(outPath, JSON.stringify(fixture, null, 2), "utf-8");
    console.log(`Saved real benchmark fixture to ${outPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
