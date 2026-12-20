import type { ArenaRun, DeltaReport, ModelDelta, PatchResult } from "./types";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeDeltaReport(
  before: ArenaRun,
  after: ArenaRun,
  patch: PatchResult,
): DeltaReport {
  const perModel: ModelDelta[] = before.models.map((m) => {
    const beforeTraces = before.traces.filter((t) => t.modelId === m.id);
    const afterTraces = after.traces.filter((t) => t.modelId === m.id);

    const beforePassed = beforeTraces.filter((t) => t.passed).length;
    const afterPassed = afterTraces.filter((t) => t.passed).length;
    const total = beforeTraces.length;

    const beforeRate = total > 0 ? beforePassed / total : 0;
    const afterRate = afterTraces.length > 0 ? afterPassed / afterTraces.length : 0;

    const beforeMap = new Map(beforeTraces.map((t) => [t.taskId, t]));
    const afterMap = new Map(afterTraces.map((t) => [t.taskId, t]));

    const regressions: ModelDelta["regressions"] = [];
    const fixes: string[] = [];

    for (const [taskId, bt] of beforeMap) {
      const at = afterMap.get(taskId);
      if (!at) continue;
      if (bt.passed && !at.passed) {
        regressions.push({
          taskId,
          modelId: m.id,
          afterIssues: at.issues,
        });
      } else if (!bt.passed && at.passed) {
        fixes.push(taskId);
      }
    }

    return {
      modelId: m.id,
      beforeRate,
      afterRate,
      beforePassed,
      afterPassed,
      total,
      deltaPoints: round1((afterRate - beforeRate) * 100),
      regressions,
      fixes,
    };
  });

  const totalRegressions = perModel.reduce((acc, m) => acc + m.regressions.length, 0);
  const totalFixes = perModel.reduce((acc, m) => acc + m.fixes.length, 0);

  return {
    specId: before.specId,
    specTitle: before.specTitle,
    mode: before.mode,
    recordedAt: after.recordedAt,
    beforeOverallRate: before.overallPassRate,
    afterOverallRate: after.overallPassRate,
    overallDeltaPoints: round1((after.overallPassRate - before.overallPassRate) * 100),
    totalRegressions,
    totalFixes,
    perModel,
    patch,
  };
}

function pct(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function formatMarkdownReport(report: DeltaReport): string {
  const modeLabel =
    report.mode === "replay"
      ? "Recorded real run (replay fixture)"
      : "Live run (BYOK)";

  const lines: string[] = [
    `# Self-Healing Tool-Use Arena — Benchmark Report`,
    ``,
    `- **Spec:** ${report.specTitle} (\`${report.specId}\`)`,
    `- **Mode:** ${modeLabel}`,
    `- **Recorded At:** ${report.recordedAt}`,
    `- **Overall Pass Rate:** **${pct(report.beforeOverallRate)} → ${pct(report.afterOverallRate)}** (**${report.overallDeltaPoints >= 0 ? "+" : ""}${report.overallDeltaPoints} pp**)`,
    `- **Tasks Fixed:** ${report.totalFixes} | **Regressions:** ${report.totalRegressions}`,
    `- **Patch Safety Check:** JSON Schema=${report.patch.safetyCheck.validJsonSchema ? "PASS" : "FAIL"}, Required Preserved=${report.patch.safetyCheck.requiredFieldsPreserved ? "PASS" : "FAIL"}, Types Preserved=${report.patch.safetyCheck.typesPreserved ? "PASS" : "FAIL"}`,
    ``,
    `## Per-Model Delta`,
    ``,
    `| Model | Before | After | Delta | Fixed | Regressions |`,
    `|---|---:|---:|---:|---:|---:|`,
  ];

  for (const m of report.perModel) {
    const sign = m.deltaPoints >= 0 ? "+" : "";
    lines.push(
      `| \`${m.modelId}\` | ${m.beforePassed}/${m.total} (${pct(m.beforeRate)}) | ${m.afterPassed}/${m.total} (${pct(m.afterRate)}) | **${sign}${m.deltaPoints} pp** | ${m.fixes.length} | ${m.regressions.length} |`,
    );
  }

  lines.push(``, `## Auto-Patch Summary (${report.patch.edits.length} edits)`, ``);
  if (report.patch.edits.length === 0) {
    lines.push(`No schema edits were required.`);
  } else {
    for (const edit of report.patch.edits) {
      lines.push(
        `- **\`${edit.toolName}.${edit.parameter}\`** (\`${edit.kind}\`): ${edit.rationale}`,
      );
    }
  }

  lines.push(``, `## Unified Schema Diff`, ``, "```diff", report.patch.unifiedDiff.trim(), "```", ``);

  return lines.join("\n");
}
