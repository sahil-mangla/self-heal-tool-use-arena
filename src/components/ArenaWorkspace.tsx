"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  Flame,
  GitCompare,
  KeyRound,
  Play,
  RotateCcw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { filterTracesByCell, summarizeFirstFailures } from "@/lib/arena/classifier";
import { formatMarkdownReport } from "@/lib/arena/delta";
import { serializeSpecForDisplay } from "@/lib/arena/parser";
import type { RecordedFixture, SpecMeta } from "@/lib/fixtures/loader";
import { ArenaHeatmap, type HeatmapFilter } from "./ArenaHeatmap";
import { ByokModal, type ByokKeys } from "./ByokModal";
import { SchemaDiffViewer } from "./SchemaDiffViewer";
import { TracePanel } from "./TracePanel";

interface ArenaWorkspaceProps {
  specs: SpecMeta[];
  fixtures: Record<string, RecordedFixture>;
}

type ActiveTab = "traces" | "heatmap" | "diff";

function pct(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ArenaWorkspace({ specs, fixtures }: ArenaWorkspaceProps) {
  const [selectedSpecId, setSelectedSpecId] = useState<string>(specs[0]?.id ?? "billing-openapi");
  const [customSpecOpen, setCustomSpecOpen] = useState(false);
  const [customSpecText, setCustomSpecText] = useState("");
  const [liveResult, setLiveResult] = useState<RecordedFixture | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [phase, setPhase] = useState<"before" | "after">("before");
  const [activeTab, setActiveTab] = useState<ActiveTab>("traces");
  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter | null>(null);
  const [onlyFailures, setOnlyFailures] = useState(false);

  const [animating, setAnimating] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number>(999);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [byokOpen, setByokOpen] = useState(false);
  const [runningLive, setRunningLive] = useState(false);
  const [byokKeys, setByokKeys] = useState<ByokKeys>({
    openrouter: "",
    openai: "",
    anthropic: "",
    gemini: "",
  });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("arena_byok_keys");
      if (saved) {
        setByokKeys((prev) => ({ ...prev, ...(JSON.parse(saved) as Partial<ByokKeys>) }));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const currentFixture = useMemo<RecordedFixture | null>(() => {
    if (liveResult && liveResult.specId === selectedSpecId) return liveResult;
    return fixtures[selectedSpecId] ?? null;
  }, [liveResult, fixtures, selectedSpecId]);

  const activeRun = currentFixture
    ? phase === "before"
      ? currentFixture.before
      : currentFixture.after
    : null;

  const fixedTaskKeys = useMemo(() => {
    const set = new Set<string>();
    if (!currentFixture) return set;
    for (const m of currentFixture.delta.perModel) {
      for (const tid of m.fixes) set.add(`${m.modelId}::${tid}`);
    }
    return set;
  }, [currentFixture]);

  const regressionTaskKeys = useMemo(() => {
    const set = new Set<string>();
    if (!currentFixture) return set;
    for (const m of currentFixture.delta.perModel) {
      for (const reg of m.regressions) set.add(`${m.modelId}::${reg.taskId}`);
    }
    return set;
  }, [currentFixture]);

  const filteredTraces = useMemo(() => {
    if (!activeRun) return [];
    let list = activeRun.traces;
    if (heatmapFilter) {
      list = filterTracesByCell(
        list,
        heatmapFilter.modelId,
        heatmapFilter.filterType,
        heatmapFilter.column,
      );
    } else if (onlyFailures) {
      list = list.filter((t) => !t.passed);
    }
    if (animating) {
      const allowedTasks = new Set(
        activeRun.tasks.slice(0, visibleCount).map((t) => t.id),
      );
      list = list.filter((t) => allowedTasks.has(t.taskId));
    }
    return list;
  }, [activeRun, heatmapFilter, onlyFailures, animating, visibleCount]);

  function stopAnimation() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setAnimating(false);
    setVisibleCount(999);
    setStatusLabel(null);
  }

  function handleSelectSpec(specId: string) {
    stopAnimation();
    setSelectedSpecId(specId);
    setLiveResult(null);
    setCustomSpecOpen(false);
    setHeatmapFilter(null);
    setOnlyFailures(false);
    setErrorMsg(null);
    setPhase("before");
  }

  function handleRunReplay() {
    if (!currentFixture) return;
    stopAnimation();
    setErrorMsg(null);
    setHeatmapFilter(null);
    setOnlyFailures(false);
    setActiveTab("traces");
    setPhase("before");
    setAnimating(true);
    setVisibleCount(1);
    const total = currentFixture.before.tasks.length;
    setStatusLabel(`Running baseline on messy schema (1/${total})`);

    let step = 1;
    let stage: "before" | "after" = "before";

    timerRef.current = setInterval(() => {
      step += 1;
      if (stage === "before" && step <= total) {
        setVisibleCount(step);
        setStatusLabel(`Running baseline on messy schema (${step}/${total})`);
      } else if (stage === "before" && step > total) {
        stage = "after";
        step = 1;
        setPhase("after");
        setVisibleCount(1);
        setStatusLabel(
          `Auto-patch verified (${currentFixture.patch.edits.length} edits), re-running (1/${total})`,
        );
      } else if (stage === "after" && step <= total) {
        setVisibleCount(step);
        setStatusLabel(
          `Auto-patch verified (${currentFixture.patch.edits.length} edits), re-running (${step}/${total})`,
        );
      } else {
        stopAnimation();
      }
    }, 220);
  }

  async function handleRunLive() {
    const rawSpec = customSpecOpen
      ? customSpecText
      : currentFixture?.patch.originalSpec.raw ?? "";
    if (!rawSpec.trim()) {
      setErrorMsg("Paste an OpenAPI YAML/JSON or MCP JSON spec first.");
      return;
    }

    try {
      window.localStorage.setItem("arena_byok_keys", JSON.stringify(byokKeys));
    } catch {
      // ignore
    }

    setRunningLive(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawSpec,
          specId: customSpecOpen ? undefined : selectedSpecId,
          credentials: byokKeys,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const nextFixture = data as RecordedFixture;
      setLiveResult(nextFixture);
      setSelectedSpecId(nextFixture.specId);
      setByokOpen(false);
      setPhase("after");
      setActiveTab("traces");
      setHeatmapFilter(null);
      setCustomSpecOpen(false);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setRunningLive(false);
    }
  }

  function handleExportPatchedJson() {
    if (!currentFixture) return;
    downloadFile(
      `${currentFixture.specId}.patched.json`,
      serializeSpecForDisplay(currentFixture.patch.patchedSpec),
      "application/json",
    );
  }

  function handleExportMarkdown() {
    if (!currentFixture) return;
    downloadFile(
      `${currentFixture.specId}-benchmark-report.md`,
      formatMarkdownReport(currentFixture.delta),
      "text/markdown",
    );
  }

  function handleHeatmapSelect(filter: HeatmapFilter | null) {
    setHeatmapFilter(filter);
    if (filter) {
      setActiveTab("traces");
      setOnlyFailures(false);
    }
  }

  const isReplay = (liveResult?.specId === selectedSpecId ? "live" : "replay") === "replay";
  const allSafe = currentFixture
    ? currentFixture.patch.safetyCheck.validJsonSchema &&
      currentFixture.patch.safetyCheck.requiredFieldsPreserved &&
      currentFixture.patch.safetyCheck.typesPreserved
    : true;

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-rule bg-paper-3">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-7 w-7 rounded-[6px] border border-rule-2 bg-paper-2 flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4 text-accent" />
            </div>
            <span className="font-medium text-sm text-ink truncate">
              Self-Healing Tool-Use Arena
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border text-xs font-medium whitespace-nowrap ${
                isReplay
                  ? "bg-cool-soft text-cool border-rule-2"
                  : "bg-ok-soft text-ok border-ok"
              }`}
            >
              {isReplay ? "Recorded real run" : "Live BYOK run"}
            </span>

            <button
              type="button"
              onClick={() => setByokOpen(true)}
              className="console-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5 text-muted" />
              Live keys
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
        {/* Heading + Primary Actions */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-2xl space-y-2.5">
              <h1 className="text-3xl sm:text-4xl text-ink leading-[1.06]">
                Audit messy tool schemas, patch them safely, verify the pass-rate delta.
              </h1>
              <p className="text-sm sm:text-base text-muted leading-relaxed">
                Runs deterministic edge-case tasks through strict{" "}
                <code className="measured text-cool">ajv</code> and contract validation.
                Real recorded runs across 3-model races on OpenRouter and NVIDIA NIM with zero
                regressions.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setCustomSpecOpen((v) => !v)}
                className="console-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-muted" />
                Paste spec
              </button>

              <button
                type="button"
                onClick={animating ? stopAnimation : handleRunReplay}
                disabled={!currentFixture}
                className="console-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {animating ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Stop replay
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Run arena
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 3 Spec Cards in a single hairline-divided Console grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-rule border border-rule rounded-[10px] overflow-hidden">
            {specs.map((spec) => {
              const selected = !customSpecOpen && selectedSpecId === spec.id;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => handleSelectSpec(spec.id)}
                  className={`text-left p-4 transition-colors cursor-pointer ${
                    selected
                      ? "bg-paper-2 ring-1 ring-inset ring-accent"
                      : "bg-paper hover:bg-paper-2 active:bg-paper-3"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-ink">{spec.label}</div>
                      <div className="text-xs text-muted mt-0.5">{spec.format}</div>
                    </div>
                    <span
                      className={`measured text-xs font-medium px-2 py-0.5 rounded-[4px] border shrink-0 whitespace-nowrap ${
                        spec.deltaPoints > 0
                          ? "bg-ok-soft text-ok border-ok"
                          : "bg-paper-3 text-ink-2 border-rule-2"
                      }`}
                    >
                      {spec.deltaPoints > 0 ? `+${spec.deltaPoints} pp` : "100%"}
                    </span>
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-muted">
                        <span>Before</span>
                        <span className="measured text-bad">{pct(spec.beforeRate)}</span>
                      </div>
                      <div className="h-1.5 rounded-[2px] bg-paper-3 border border-rule overflow-hidden">
                        <div
                          className="h-full w-full origin-left bg-bad transition-transform duration-300"
                          style={{ transform: `scaleX(${spec.beforeRate})` }}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-muted">
                        <span>After</span>
                        <span className="measured text-ok">{pct(spec.afterRate)}</span>
                      </div>
                      <div className="h-1.5 rounded-[2px] bg-paper-3 border border-rule overflow-hidden">
                        <div
                          className="h-full w-full origin-left bg-ok transition-transform duration-300"
                          style={{ transform: `scaleX(${spec.afterRate})` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-muted mt-3 leading-relaxed">{spec.description}</p>
                </button>
              );
            })}
          </div>

          {customSpecOpen && (
            <div className="rounded-[10px] border border-rule bg-paper-2 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink">
                  Paste custom OpenAPI JSON/YAML or MCP tool definitions JSON
                </span>
                <button
                  type="button"
                  onClick={() => setCustomSpecOpen(false)}
                  className="text-xs text-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <textarea
                value={customSpecText}
                onChange={(e) => setCustomSpecText(e.target.value)}
                rows={7}
                placeholder='{"name": "my-mcp", "tools": [{"name": "create_item", "description": "...", "inputSchema": {"type": "object", "required": ["title"], "properties": {"title": {"type": "string"}}}}]}'
                className="measured w-full rounded-[6px] border border-rule bg-paper-3 p-3 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted">
                  Custom specs run live using your own API key (OpenRouter, OpenAI, Anthropic, or
                  Gemini).
                </span>
                <button
                  type="button"
                  onClick={() => setByokOpen(true)}
                  className="console-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Run custom spec
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-[6px] border border-bad bg-bad-soft px-4 py-2.5 text-xs text-bad">
              {errorMsg}
            </div>
          )}
        </section>

        {statusLabel && (
          <div className="rounded-[6px] border border-rule-2 bg-cool-soft px-4 py-2 flex items-center justify-between text-xs text-cool">
            <span>{statusLabel}</span>
            <span className="font-medium">
              {phase === "before" ? "Phase 1: baseline" : "Phase 3: patched"}
            </span>
          </div>
        )}

        {/* Headline Reading Panel */}
        {currentFixture && (
          <section className="rounded-[10px] border border-rule bg-paper-2 overflow-hidden">
            <div className="p-5 flex flex-wrap items-center justify-between gap-6">
              <div className="flex flex-wrap items-center gap-8">
                <div>
                  <div className="text-xs font-medium text-muted">Pass-rate delta</div>
                  <div className="flex items-baseline gap-3 mt-1">
                    <span className="measured text-2xl sm:text-3xl text-muted line-through">
                      {pct(currentFixture.delta.beforeOverallRate)}
                    </span>
                    <ArrowRight className="h-5 w-5 text-muted self-center" />
                    <span className="measured text-3xl sm:text-4xl text-ink">
                      {pct(currentFixture.delta.afterOverallRate)}
                    </span>
                    <span
                      className={`measured text-xs font-medium px-2 py-0.5 rounded-[4px] border ${
                        currentFixture.delta.overallDeltaPoints > 0
                          ? "bg-ok-soft text-ok border-ok"
                          : "bg-paper-3 text-ink-2 border-rule-2"
                      }`}
                    >
                      {currentFixture.delta.overallDeltaPoints >= 0 ? "+" : ""}
                      {currentFixture.delta.overallDeltaPoints} pp
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-5 border-t sm:border-t-0 sm:border-l border-rule pt-4 sm:pt-0 sm:pl-6">
                  <div>
                    <div className="text-xs text-muted">Fixed</div>
                    <div className="measured text-lg text-cool mt-0.5">
                      {currentFixture.delta.totalFixes}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Regressions</div>
                    <div
                      className={`measured text-lg mt-0.5 ${
                        currentFixture.delta.totalRegressions === 0 ? "text-ok" : "text-bad"
                      }`}
                    >
                      {currentFixture.delta.totalRegressions}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Schema edits</div>
                    <div className="measured text-lg text-ink mt-0.5">
                      {currentFixture.patch.edits.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Safety</div>
                    <div
                      className={`inline-flex items-center gap-1 text-sm font-medium mt-1 ${
                        allSafe ? "text-ok" : "text-bad"
                      }`}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {allSafe ? "Verified" : "Review"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportPatchedJson}
                  className="console-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-muted" />
                  Patched JSON
                  <Download className="h-3 w-3 text-muted" />
                </button>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="console-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-muted" />
                  Report .md
                  <Download className="h-3 w-3 text-muted" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-5 pb-5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">Original messy schema</span>
                  <span className="measured text-bad">
                    {pct(currentFixture.delta.beforeOverallRate)}
                  </span>
                </div>
                <div className="h-2 rounded-[2px] bg-paper-3 border border-rule overflow-hidden">
                  <div
                    className="h-full w-full origin-left bg-bad transition-transform duration-500"
                    style={{ transform: `scaleX(${currentFixture.delta.beforeOverallRate})` }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted">Auto-patched schema</span>
                  <span className="measured text-ok">
                    {pct(currentFixture.delta.afterOverallRate)}
                  </span>
                </div>
                <div className="h-2 rounded-[2px] bg-paper-3 border border-rule overflow-hidden">
                  <div
                    className="h-full w-full origin-left bg-ok transition-transform duration-500"
                    style={{ transform: `scaleX(${currentFixture.delta.afterOverallRate})` }}
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-2.5 border-t border-rule bg-paper-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Source:{" "}
                  <span className="text-ink-2">
                    {currentFixture.mode === "replay"
                      ? `Recorded real run (${currentFixture.provider})`
                      : `Live BYOK (${currentFixture.provider})`}
                  </span>
                </span>
                <span>
                  Model:{" "}
                  <code className="measured text-cool">
                    {currentFixture.models.map((m) => m.id).join(", ")}
                  </code>
                </span>
                <span className="measured">
                  {new Date(currentFixture.recordedAt).toISOString().slice(0, 10)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-ok">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Verified from recorded traces
              </span>
            </div>
          </section>
        )}

        {/* Tabs + Phase Controls */}
        {currentFixture && activeRun && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-[6px] border border-rule bg-paper-3 p-0.5">
                <TabButton
                  active={activeTab === "traces"}
                  onClick={() => setActiveTab("traces")}
                  icon={<Activity className="h-3.5 w-3.5" />}
                  label={`Traces (${filteredTraces.length})`}
                />
                <TabButton
                  active={activeTab === "heatmap"}
                  onClick={() => setActiveTab("heatmap")}
                  icon={<Flame className="h-3.5 w-3.5" />}
                  label="Failure heatmap"
                />
                <TabButton
                  active={activeTab === "diff"}
                  onClick={() => setActiveTab("diff")}
                  icon={<GitCompare className="h-3.5 w-3.5" />}
                  label={`Auto-patch diff (${currentFixture.patch.edits.length})`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {heatmapFilter && activeTab === "traces" && (
                  <button
                    type="button"
                    onClick={() => setHeatmapFilter(null)}
                    className="console-btn px-2.5 py-1.5 text-xs text-cool bg-cool-soft cursor-pointer"
                  >
                    Filter: {heatmapFilter.column} ×
                  </button>
                )}

                {activeTab === "traces" && !heatmapFilter && (
                  <button
                    type="button"
                    onClick={() => setOnlyFailures((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-[6px] text-xs font-medium border transition-colors cursor-pointer ${
                      onlyFailures
                        ? "bg-bad-soft text-bad border-bad"
                        : "bg-paper-2 text-muted border-rule hover:text-ink active:bg-paper-3"
                    }`}
                  >
                    Failures only
                  </button>
                )}

                {activeTab !== "diff" && (
                  <div className="inline-flex rounded-[6px] border border-rule bg-paper-3 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPhase("before");
                        setHeatmapFilter(null);
                      }}
                      className={`px-3 py-1 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                        phase === "before"
                          ? "bg-bad-soft text-bad"
                          : "text-muted hover:text-ink active:bg-paper-2"
                      }`}
                    >
                      Before ({pct(currentFixture.before.overallPassRate)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhase("after");
                        setHeatmapFilter(null);
                      }}
                      className={`px-3 py-1 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
                        phase === "after"
                          ? "bg-ok-soft text-ok"
                          : "text-muted hover:text-ink active:bg-paper-2"
                      }`}
                    >
                      After ({pct(currentFixture.after.overallPassRate)})
                    </button>
                  </div>
                )}
              </div>
            </div>

            {activeTab === "traces" && (
              <TracePanel
                models={currentFixture.models}
                tasks={activeRun.tasks}
                traces={filteredTraces}
                fixedTaskKeys={fixedTaskKeys}
                regressionTaskKeys={regressionTaskKeys}
                phase={phase}
              />
            )}

            {activeTab === "heatmap" && (
              <ArenaHeatmap
                heatmap={activeRun.heatmap}
                firstFailures={summarizeFirstFailures(activeRun.traces)}
                activeFilter={heatmapFilter}
                onSelectCell={handleHeatmapSelect}
              />
            )}

            {activeTab === "diff" && <SchemaDiffViewer patch={currentFixture.patch} />}
          </section>
        )}
      </main>

      <footer className="border-t border-rule mt-12 py-6 bg-paper-3">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>Built by Sahil Mangla</span>
          <span>Zero login, no database, safe-patch invariants enforced by ajv</span>
        </div>
      </footer>

      <ByokModal
        open={byokOpen}
        keys={byokKeys}
        onChange={setByokKeys}
        onClose={() => setByokOpen(false)}
        onRunLive={handleRunLive}
        running={runningLive}
      />
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-xs font-medium transition-colors cursor-pointer ${
        active
          ? "bg-paper-2 text-ink"
          : "text-muted hover:text-ink active:bg-paper-2"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
