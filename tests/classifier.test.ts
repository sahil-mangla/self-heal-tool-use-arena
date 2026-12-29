import { describe, expect, it } from "vitest";
import {
  buildHeatmap,
  clusterFailures,
  computePassRates,
  computeSchemaHash,
  filterTracesByCell,
  summarizeFirstFailures,
} from "../src/lib/arena/classifier";
import type { TraceResult } from "../src/lib/arena/types";

const sampleTraces: TraceResult[] = [
  {
    taskId: "t1",
    taskTitle: "Task 1",
    modelId: "m1",
    expectedTool: "create_invoice",
    call: null,
    passed: false,
    issues: [{ mode: "enum_hallucination", parameter: "currency", message: "bad enum" }],
  },
  {
    taskId: "t2",
    taskTitle: "Task 2",
    modelId: "m1",
    expectedTool: "create_invoice",
    call: null,
    passed: true,
    issues: [],
  },
  {
    taskId: "t1",
    taskTitle: "Task 1",
    modelId: "m2",
    expectedTool: "create_invoice",
    call: null,
    passed: false,
    issues: [
      { mode: "enum_hallucination", parameter: "currency", message: "bad enum" },
      { mode: "bad_format", parameter: "due_date", message: "bad date" },
    ],
  },
];

describe("classifier & heatmap", () => {
  it("computes per-model and overall pass rates accurately", () => {
    const { passRates, overallPassRate } = computePassRates(["m1", "m2"], sampleTraces);
    expect(passRates[0]).toEqual({ modelId: "m1", passed: 1, total: 2, rate: 0.5 });
    expect(passRates[1]).toEqual({ modelId: "m2", passed: 0, total: 1, rate: 0 });
    expect(overallPassRate).toBeCloseTo(1 / 3);
  });

  it("builds heatmap matrix and filters traces by clicked cell", () => {
    const heatmap = buildHeatmap(["m1", "m2"], sampleTraces);
    expect(heatmap.modes).toEqual(["enum_hallucination", "bad_format"]);
    expect(heatmap.parameters).toEqual(["currency", "due_date"]);

    const filtered = filterTracesByCell(sampleTraces, "m2", "mode", "bad_format");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.taskId).toBe("t1");
  });

  it("clusters failures sorted by frequency descending", () => {
    const clusters = clusterFailures(sampleTraces);
    expect(clusters[0]?.parameter).toBe("currency");
    expect(clusters[0]?.count).toBe(2);
    expect(clusters[0]?.modelsAffected).toEqual(["m1", "m2"]);
  });

  it("summarizes top first-failing field per tool", () => {
    const summary = summarizeFirstFailures(sampleTraces);
    expect(summary).toEqual([
      {
        toolName: "create_invoice",
        parameter: "currency",
        mode: "enum_hallucination",
        count: 2,
        totalToolFailures: 2,
      },
    ]);
  });

  it("computes deterministic schema hash that changes when schema changes", () => {
    const hashA = computeSchemaHash([
      { name: "pay", description: "Pay", inputSchema: { type: "object", properties: { amount: { type: "integer" } } } },
    ]);
    const hashA2 = computeSchemaHash([
      { name: "pay", description: "Pay", inputSchema: { type: "object", properties: { amount: { type: "integer" } } } },
    ]);
    const hashB = computeSchemaHash([
      { name: "pay", description: "Pay", inputSchema: { type: "object", properties: { amount: { type: "integer", minimum: 1 } } } },
    ]);
    expect(hashA).toBe(hashA2);
    expect(hashA).not.toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{8}$/);
  });
});
