import type {
  FailureMode,
  HeatmapCell,
  HeatmapData,
  ModelPassRate,
  TraceResult,
} from "./types";

export const ALL_FAILURE_MODES: FailureMode[] = [
  "wrong_tool",
  "missing_required",
  "wrong_type",
  "enum_hallucination",
  "bad_format",
  "nested_key_error",
  "extra_unknown_key",
  "mutual_exclusion",
  "unit_or_value_error",
];

export interface FailureCluster {
  toolName: string;
  parameter: string;
  mode: FailureMode;
  count: number;
  modelsAffected: string[];
  sampleMessages: string[];
  traceIds: string[];
}

export function computePassRates(
  models: string[],
  traces: TraceResult[],
): { passRates: ModelPassRate[]; overallPassRate: number } {
  const passRates: ModelPassRate[] = models.map((modelId) => {
    const modelTraces = traces.filter((t) => t.modelId === modelId);
    const passed = modelTraces.filter((t) => t.passed).length;
    const total = modelTraces.length;
    return {
      modelId,
      passed,
      total,
      rate: total > 0 ? passed / total : 0,
    };
  });

  const totalPassed = traces.filter((t) => t.passed).length;
  const overallPassRate = traces.length > 0 ? totalPassed / traces.length : 0;

  return { passRates, overallPassRate };
}

export function buildHeatmap(models: string[], traces: TraceResult[]): HeatmapData {
  const modesPresent = new Set<FailureMode>();
  const paramsPresent = new Set<string>();

  const modeMap = new Map<string, string[]>();
  const paramMap = new Map<string, string[]>();
  const modelTotals = new Map<string, number>();

  for (const m of models) {
    modelTotals.set(m, traces.filter((t) => t.modelId === m).length);
  }

  for (const trace of traces) {
    if (trace.passed) continue;
    for (const issue of trace.issues) {
      modesPresent.add(issue.mode);
      paramsPresent.add(issue.parameter);

      const modeKey = `${trace.modelId}::${issue.mode}`;
      const existingMode = modeMap.get(modeKey) ?? [];
      if (!existingMode.includes(trace.taskId)) existingMode.push(trace.taskId);
      modeMap.set(modeKey, existingMode);

      const paramKey = `${trace.modelId}::${issue.parameter}`;
      const existingParam = paramMap.get(paramKey) ?? [];
      if (!existingParam.includes(trace.taskId)) existingParam.push(trace.taskId);
      paramMap.set(paramKey, existingParam);
    }
  }

  const modes = ALL_FAILURE_MODES.filter((m) => modesPresent.has(m));
  const parameters = Array.from(paramsPresent).sort();

  const byMode: HeatmapCell[] = [];
  for (const modelId of models) {
    const totalTasks = modelTotals.get(modelId) ?? 0;
    for (const mode of modes) {
      const traceIds = modeMap.get(`${modelId}::${mode}`) ?? [];
      byMode.push({
        modelId,
        column: mode,
        count: traceIds.length,
        totalTasks,
        traceIds,
      });
    }
  }

  const byParameter: HeatmapCell[] = [];
  for (const modelId of models) {
    const totalTasks = modelTotals.get(modelId) ?? 0;
    for (const param of parameters) {
      const traceIds = paramMap.get(`${modelId}::${param}`) ?? [];
      byParameter.push({
        modelId,
        column: param,
        count: traceIds.length,
        totalTasks,
        traceIds,
      });
    }
  }

  return { models, modes, parameters, byMode, byParameter };
}

export function clusterFailures(traces: TraceResult[]): FailureCluster[] {
  const map = new Map<
    string,
    {
      toolName: string;
      parameter: string;
      mode: FailureMode;
      count: number;
      modelsAffected: Set<string>;
      sampleMessages: string[];
      traceIds: Set<string>;
    }
  >();

  for (const trace of traces) {
    if (trace.passed) continue;
    for (const issue of trace.issues) {
      const key = `${trace.expectedTool}::${issue.parameter}::${issue.mode}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          toolName: trace.expectedTool,
          parameter: issue.parameter,
          mode: issue.mode,
          count: 0,
          modelsAffected: new Set(),
          sampleMessages: [],
          traceIds: new Set(),
        };
        map.set(key, entry);
      }
      entry.count += 1;
      entry.modelsAffected.add(trace.modelId);
      entry.traceIds.add(trace.taskId);
      if (
        entry.sampleMessages.length < 3 &&
        !entry.sampleMessages.includes(issue.message)
      ) {
        entry.sampleMessages.push(issue.message);
      }
    }
  }

  return Array.from(map.values())
    .map((e) => ({
      toolName: e.toolName,
      parameter: e.parameter,
      mode: e.mode,
      count: e.count,
      modelsAffected: Array.from(e.modelsAffected),
      sampleMessages: e.sampleMessages,
      traceIds: Array.from(e.traceIds),
    }))
    .sort((a, b) => b.count - a.count);
}

export function filterTracesByCell(
  traces: TraceResult[],
  modelId: string,
  filterType: "mode" | "parameter",
  column: string,
): TraceResult[] {
  return traces.filter((t) => {
    if (t.modelId !== modelId || t.passed) return false;
    return t.issues.some((i) =>
      filterType === "mode" ? i.mode === column : i.parameter === column,
    );
  });
}
