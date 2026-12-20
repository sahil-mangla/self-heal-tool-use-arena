import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildHeatmap, computePassRates } from "../src/lib/arena/classifier";
import { computeDeltaReport, formatMarkdownReport } from "../src/lib/arena/delta";
import { parseToolSpec } from "../src/lib/arena/parser";
import { generateAutoPatch } from "../src/lib/arena/patcher";
import type { ArenaRun, ModelConfig, TraceResult } from "../src/lib/arena/types";

const billingRaw = fs.readFileSync(
  path.join(process.cwd(), "specs/billing-openapi.yaml"),
  "utf-8",
);
const billingSpec = parseToolSpec(billingRaw, "billing-openapi");

const models: ModelConfig[] = [
  { id: "m1", label: "M1", provider: "openrouter", model: "a/b" },
  { id: "m2", label: "M2", provider: "openrouter", model: "c/d" },
];

function makeRun(phase: "before" | "after", traces: TraceResult[]): ArenaRun {
  const ids = models.map((m) => m.id);
  const { passRates, overallPassRate } = computePassRates(ids, traces);
  return {
    specId: billingSpec.id,
    specTitle: billingSpec.title,
    phase,
    mode: "live",
    recordedAt: "2026-12-20T12:00:00Z",
    models,
    tasks: [],
    traces,
    passRates,
    overallPassRate,
    heatmap: buildHeatmap(ids, traces),
  };
}

describe("computeDeltaReport & formatMarkdownReport", () => {
  it("calculates exact pass-rate delta, fixes, and regressions", () => {
    const before = makeRun("before", [
      { taskId: "t1", taskTitle: "T1", modelId: "m1", expectedTool: "create_invoice", call: null, passed: false, issues: [] },
      { taskId: "t2", taskTitle: "T2", modelId: "m1", expectedTool: "create_invoice", call: null, passed: true, issues: [] },
      { taskId: "t1", taskTitle: "T1", modelId: "m2", expectedTool: "create_invoice", call: null, passed: false, issues: [] },
      { taskId: "t2", taskTitle: "T2", modelId: "m2", expectedTool: "create_invoice", call: null, passed: true, issues: [] },
    ]);
    const after = makeRun("after", [
      { taskId: "t1", taskTitle: "T1", modelId: "m1", expectedTool: "create_invoice", call: null, passed: true, issues: [] },
      { taskId: "t2", taskTitle: "T2", modelId: "m1", expectedTool: "create_invoice", call: null, passed: true, issues: [] },
      { taskId: "t1", taskTitle: "T1", modelId: "m2", expectedTool: "create_invoice", call: null, passed: true, issues: [] },
      { taskId: "t2", taskTitle: "T2", modelId: "m2", expectedTool: "create_invoice", call: null, passed: false, issues: [{ mode: "bad_format", parameter: "due_date", message: "oops" }] },
    ]);

    const patch = generateAutoPatch(billingSpec, [], before.traces);
    const delta = computeDeltaReport(before, after, patch);

    expect(delta.overallDeltaPoints).toBe(25);
    expect(delta.totalFixes).toBe(2);
    expect(delta.totalRegressions).toBe(1);

    const md = formatMarkdownReport(delta);
    expect(md).toContain("50% → 75%");
    expect(md).toContain("+25 pp");
    expect(md).toContain("Regressions:** 1");
  });
});
