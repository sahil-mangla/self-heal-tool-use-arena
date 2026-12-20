"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { PatchResult } from "@/lib/arena/types";

interface SchemaDiffViewerProps {
  patch: PatchResult;
}

export function SchemaDiffViewer({ patch }: SchemaDiffViewerProps) {
  const diffLines = patch.unifiedDiff.split("\n");
  const safe =
    patch.safetyCheck.validJsonSchema &&
    patch.safetyCheck.requiredFieldsPreserved &&
    patch.safetyCheck.typesPreserved;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-rule bg-paper-2 px-4 py-3">
        <div className="flex items-center gap-2">
          {safe ? (
            <CheckCircle2 className="h-4 w-4 text-ok shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-accent shrink-0" />
          )}
          <span className="text-sm font-medium text-ink">
            {safe ? "Safe patch verified" : "Safety check warning"}
          </span>
          <span className="text-xs text-muted">
            ({patch.edits.length} schema edit{patch.edits.length === 1 ? "" : "s"})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <SafetyPill label="JSON Schema valid" ok={patch.safetyCheck.validJsonSchema} />
          <SafetyPill label="Required preserved" ok={patch.safetyCheck.requiredFieldsPreserved} />
          <SafetyPill label="Types preserved" ok={patch.safetyCheck.typesPreserved} />
        </div>
      </div>

      {patch.edits.length > 0 ? (
        <div className="rounded-[10px] border border-rule bg-paper-2 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-rule">
            <h4 className="text-xs font-medium text-muted">Auto-patch rationales</h4>
          </div>
          <div className="divide-y divide-rule max-h-64 overflow-y-auto">
            {patch.edits.map((edit, idx) => (
              <div
                key={`${edit.toolName}-${edit.parameter}-${edit.kind}-${idx}`}
                className="px-4 py-2.5 flex flex-wrap items-start gap-2.5 text-xs"
              >
                <span className="measured text-ink font-medium shrink-0">
                  {edit.toolName}.{edit.parameter}
                </span>
                <span className="px-1.5 py-0.5 rounded-[4px] border border-rule-2 bg-cool-soft text-cool text-xs shrink-0">
                  {edit.kind.replace(/_/g, " ")}
                </span>
                <span className="text-ink-2 leading-relaxed">{edit.rationale}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-[10px] border border-rule bg-paper-2 p-6 text-center">
          <p className="text-sm text-ink font-medium">No schema edits needed.</p>
          <p className="text-xs text-muted mt-1">
            All baseline tool calls passed validation, so the auto-patcher left the schema untouched.
          </p>
        </div>
      )}

      <div className="rounded-[10px] border border-rule bg-paper-3 overflow-hidden">
        <div className="px-4 py-2 border-b border-rule bg-paper-2 flex items-center justify-between">
          <span className="measured text-xs text-ink-2">
            {patch.originalSpec.id}.before.json → {patch.originalSpec.id}.patched.json
          </span>
          <span className="text-xs text-muted">Unified diff</span>
        </div>
        <pre className="measured p-4 text-xs leading-relaxed overflow-x-auto max-h-[480px] overflow-y-auto">
          {diffLines.map((line, i) => {
            let cls = "text-muted";
            if (line.startsWith("+") && !line.startsWith("+++")) {
              cls = "bg-ok-soft text-ok block -mx-4 px-4";
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              cls = "bg-bad-soft text-bad block -mx-4 px-4";
            } else if (line.startsWith("@@")) {
              cls = "text-cool block -mx-4 px-4 pt-1";
            } else if (line.startsWith("---") || line.startsWith("+++") || line.startsWith("===")) {
              cls = "text-muted block";
            }
            return (
              <span key={i} className={cls}>
                {line || " "}
              </span>
            );
          })}
        </pre>
      </div>
    </div>
  );
}

function SafetyPill({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={`px-2 py-0.5 rounded-[4px] border font-medium ${
        ok
          ? "bg-ok-soft text-ok border-ok"
          : "bg-bad-soft text-bad border-bad"
      }`}
    >
      {ok ? "✓" : "✗"} {label}
    </span>
  );
}
