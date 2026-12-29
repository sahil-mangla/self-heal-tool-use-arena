"use client";

import { useState } from "react";
import type { FirstFailureEntry, HeatmapData } from "@/lib/arena/types";

export interface HeatmapFilter {
  modelId: string;
  filterType: "mode" | "parameter";
  column: string;
}

interface ArenaHeatmapProps {
  heatmap: HeatmapData;
  firstFailures?: FirstFailureEntry[];
  activeFilter: HeatmapFilter | null;
  onSelectCell: (filter: HeatmapFilter | null) => void;
}

function formatModeLabel(mode: string): string {
  return mode.replace(/_/g, " ");
}

function cellTone(count: number, maxCount: number): string {
  if (count === 0) return "bg-paper-3 text-muted border-rule";
  const ratio = maxCount > 0 ? count / maxCount : 0;
  if (ratio >= 0.75) return "bg-bad-soft text-bad border-bad";
  if (ratio >= 0.4) return "bg-bad-soft text-ink border-bad";
  return "bg-bad-soft text-ink-2 border-rule-2";
}

export function ArenaHeatmap({
  heatmap,
  firstFailures,
  activeFilter,
  onSelectCell,
}: ArenaHeatmapProps) {
  const [view, setView] = useState<"mode" | "parameter">("mode");

  const columns = view === "mode" ? heatmap.modes : heatmap.parameters;
  const cells = view === "mode" ? heatmap.byMode : heatmap.byParameter;
  const maxCount = Math.max(1, ...cells.map((c) => c.count));

  if (columns.length === 0) {
    return (
      <div className="rounded-[10px] border border-rule bg-paper-2 p-6 text-center">
        <p className="text-sm text-ok font-medium">
          Zero failures recorded. No heatmap cells to display.
        </p>
        <p className="text-xs text-muted mt-1">
          Every tool call passed strict JSON Schema and backend contract validation.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[10px] border border-rule bg-paper-2 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-rule">
        <div>
          <h3 className="text-sm text-ink">Failure heatmap</h3>
          <p className="text-xs text-muted mt-0.5">
            Select any non-zero cell to filter the trace log to those exact failures.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeFilter && (
            <button
              type="button"
              onClick={() => onSelectCell(null)}
              className="console-btn px-2.5 py-1 text-xs text-cool border-rule-2 bg-cool-soft cursor-pointer"
            >
              Clear filter
            </button>
          )}
          <div className="inline-flex rounded-[6px] border border-rule bg-paper-3 p-0.5">
            <button
              type="button"
              onClick={() => setView("mode")}
              className={`px-2.5 py-1 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                view === "mode"
                  ? "bg-cool-soft text-cool"
                  : "text-muted hover:text-ink active:bg-paper-2"
              }`}
            >
              By failure mode
            </button>
            <button
              type="button"
              onClick={() => setView("parameter")}
              className={`px-2.5 py-1 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                view === "parameter"
                  ? "bg-cool-soft text-cool"
                  : "text-muted hover:text-ink active:bg-paper-2"
              }`}
            >
              By parameter
            </button>
          </div>
        </div>
      </div>

      {firstFailures && firstFailures.length > 0 && (
        <div className="px-4 py-2.5 border-b border-rule bg-paper-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted font-medium">Top first failure per tool:</span>
          {firstFailures.map((entry) => (
            <span
              key={entry.toolName}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] bg-paper-2 border border-rule text-ink-2"
            >
              <code className="measured text-cool">{entry.toolName}</code>
              <span className="text-muted">→</span>
              <code className="measured text-ink">{entry.parameter}</code>
              <span className="text-muted">
                ({entry.count}/{entry.totalToolFailures})
              </span>
            </span>
          ))}
        </div>
      )}

      <div className="overflow-x-auto p-4">
        <table className="w-full border-separate border-spacing-1.5 text-left">
          <thead>
            <tr>
              <th className="text-xs font-medium text-muted pr-3 pb-1 whitespace-nowrap">
                Model
              </th>
              {columns.map((col) => (
                <th
                  key={col}
                  className="text-xs font-medium text-muted px-2 pb-1 text-center whitespace-nowrap"
                >
                  {view === "mode" ? formatModeLabel(col) : col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {heatmap.models.map((modelId) => (
              <tr key={modelId}>
                <td className="measured text-xs text-ink-2 pr-3 whitespace-nowrap">
                  {modelId}
                </td>
                {columns.map((col) => {
                  const cell = cells.find((c) => c.modelId === modelId && c.column === col);
                  const count = cell?.count ?? 0;
                  const isActive =
                    activeFilter?.modelId === modelId &&
                    activeFilter?.filterType === view &&
                    activeFilter?.column === col;

                  return (
                    <td key={`${modelId}-${col}`} className="p-0">
                      <button
                        type="button"
                        disabled={count === 0}
                        onClick={() => {
                          if (isActive) {
                            onSelectCell(null);
                          } else {
                            onSelectCell({ modelId, filterType: view, column: col });
                          }
                        }}
                        className={`measured w-full min-w-[76px] h-10 rounded-[6px] border text-xs font-medium transition-colors flex items-center justify-center ${cellTone(count, maxCount)} ${
                          count > 0
                            ? "cursor-pointer hover:border-accent active:opacity-80"
                            : "cursor-default"
                        } ${isActive ? "ring-2 ring-accent ring-offset-1 ring-offset-paper-2" : ""}`}
                        title={
                          count > 0
                            ? `${count} failure(s) for ${modelId} on ${col}`
                            : "0 failures"
                        }
                      >
                        {count}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
