"use client";

import { CheckCircle2, Clock, XCircle } from "lucide-react";
import type { ModelConfig, TestTask, TraceResult } from "@/lib/arena/types";

interface TracePanelProps {
  models: ModelConfig[];
  tasks: TestTask[];
  traces: TraceResult[];
  fixedTaskKeys: Set<string>;
  regressionTaskKeys: Set<string>;
  phase: "before" | "after";
}

export function TracePanel({
  models,
  tasks,
  traces,
  fixedTaskKeys,
  regressionTaskKeys,
  phase,
}: TracePanelProps) {
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const gridCols =
    models.length === 1
      ? "grid-cols-1"
      : models.length === 2
        ? "grid-cols-1 lg:grid-cols-2"
        : "grid-cols-1 lg:grid-cols-3";

  const visibleTaskIds = new Set(traces.map((t) => t.taskId));
  const orderedTasks = tasks.filter((t) => visibleTaskIds.has(t.id));

  if (orderedTasks.length === 0) {
    return (
      <div className="rounded-[10px] border border-rule bg-paper-2 p-8 text-center">
        <p className="text-sm text-muted">No traces match the current filter.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {orderedTasks.map((task) => {
        const promptObj = taskMap.get(task.id);
        return (
          <div
            key={task.id}
            className="rounded-[10px] border border-rule bg-paper-2 overflow-hidden animate-trace-enter hover:border-rule-2 transition-colors"
          >
            <div className="px-4 py-3 border-b border-rule flex flex-wrap items-start justify-between gap-2 bg-paper-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="measured text-xs px-1.5 py-0.5 rounded-[4px] bg-paper-2 text-ink-2 border border-rule">
                    {task.id}
                  </span>
                  <span className="text-sm font-medium text-ink">{task.title}</span>
                  <span className="text-xs px-1.5 py-0.5 rounded-[4px] bg-paper-2 text-muted border border-rule">
                    {task.category.replace(/_/g, " ")}
                  </span>
                </div>
                <p className="text-xs text-muted mt-1.5 leading-relaxed">
                  {promptObj?.prompt ?? task.prompt}
                </p>
              </div>
              <span className="text-xs text-muted shrink-0">
                Expects <code className="measured text-cool">{task.expectedTool}</code>
              </span>
            </div>

            <div className={`grid ${gridCols} divide-y lg:divide-y-0 lg:divide-x divide-rule`}>
              {models.map((model) => {
                const trace = traces.find(
                  (tr) => tr.taskId === task.id && tr.modelId === model.id,
                );
                if (!trace) return null;

                const key = `${model.id}::${task.id}`;
                const wasFixed = phase === "after" && fixedTaskKeys.has(key);
                const regressed = phase === "after" && regressionTaskKeys.has(key);
                const isFalseGreen =
                  !trace.passed &&
                  (trace.falseGreen ??
                    (trace.issues.length > 0 &&
                      trace.issues.every(
                        (i) =>
                          i.mode === "unit_or_value_error" ||
                          i.mode === "mutual_exclusion",
                      )));

                return (
                  <div key={model.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {trace.passed ? (
                          <CheckCircle2 className="h-4 w-4 text-ok shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-bad shrink-0" />
                        )}
                        <span className="text-xs font-medium text-ink">{model.label}</span>
                        <span
                          className={`text-xs font-medium px-1.5 py-0.5 rounded-[4px] border ${
                            trace.passed
                              ? "bg-ok-soft text-ok border-ok"
                              : "bg-bad-soft text-bad border-bad"
                          }`}
                        >
                          {trace.passed ? "Pass" : "Fail"}
                        </span>
                        {isFalseGreen && (
                          <span
                            className="text-xs font-medium px-1.5 py-0.5 rounded-[4px] bg-accent-soft text-accent border border-accent"
                            title="Passed raw JSON Schema validation, but failed backend contract check."
                          >
                            False green
                          </span>
                        )}
                        {wasFixed && (
                          <span className="text-xs font-medium px-1.5 py-0.5 rounded-[4px] bg-cool-soft text-cool border border-rule-2">
                            Fail → Pass
                          </span>
                        )}
                        {regressed && (
                          <span className="text-xs font-medium px-1.5 py-0.5 rounded-[4px] bg-accent-soft text-accent border border-accent">
                            Regression
                          </span>
                        )}
                      </div>

                      {trace.call && (
                        <div className="flex items-center gap-3 text-xs text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            <span className="measured">{trace.call.latencyMs}ms</span>
                          </span>
                          {trace.call.outputTokens !== undefined && (
                            <span>
                              <span className="measured">{trace.call.outputTokens}</span> tok
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-[6px] bg-paper-3 border border-rule p-3 overflow-x-auto">
                      {trace.call ? (
                        <pre className="measured text-xs leading-relaxed text-ink-2">
                          <span className="text-cool">{trace.call.toolName}</span>(
                          {JSON.stringify(trace.call.arguments, null, 2)})
                        </pre>
                      ) : (
                        <p className="text-xs text-bad">
                          {trace.error ?? "No tool call emitted."}
                        </p>
                      )}
                    </div>

                    {trace.issues.length > 0 && (
                      <div className="space-y-1.5">
                        {trace.issues.map((issue, idx) => (
                          <div
                            key={idx}
                            className="flex flex-wrap items-baseline gap-2 text-xs rounded-[6px] bg-bad-soft border border-rule px-2.5 py-1.5"
                          >
                            <span className="font-medium text-bad shrink-0">
                              {issue.mode.replace(/_/g, " ")}
                            </span>
                            <code className="measured text-ink shrink-0">{issue.parameter}</code>
                            <span className="text-ink-2">{issue.message}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
