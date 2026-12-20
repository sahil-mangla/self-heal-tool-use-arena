import billingFixture from "./billing-openapi.json";
import githubFixture from "./github-mcp.json";
import calendarFixture from "./calendar-booking.json";
import type { ArenaRun, DeltaReport, ModelConfig, PatchResult } from "../arena/types";

export interface RecordedFixture {
  specId: string;
  specTitle: string;
  mode: "replay";
  provider: string;
  recordedAt: string;
  models: ModelConfig[];
  before: ArenaRun;
  after: ArenaRun;
  patch: PatchResult;
  delta: DeltaReport;
}

export interface SpecMeta {
  id: string;
  label: string;
  shortTitle: string;
  format: string;
  description: string;
  toolCount: number;
  taskCount: number;
  beforeRate: number;
  afterRate: number;
  deltaPoints: number;
}

const FIXTURES: Record<string, RecordedFixture> = {
  "billing-openapi": billingFixture as unknown as RecordedFixture,
  "github-mcp": githubFixture as unknown as RecordedFixture,
  "calendar-booking": calendarFixture as unknown as RecordedFixture,
};

export const PRELOADED_SPECS: SpecMeta[] = [
  {
    id: "billing-openapi",
    label: "Stripe-like Billing",
    shortTitle: "Acme Billing API",
    format: "OpenAPI 3.0 YAML",
    description:
      "Invoices, refunds & subscriptions with vague cent/dollar amounts, missing enums, and nested address keys.",
    toolCount: FIXTURES["billing-openapi"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["billing-openapi"]!.before.tasks.length,
    beforeRate: FIXTURES["billing-openapi"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["billing-openapi"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["billing-openapi"]!.delta.overallDeltaPoints,
  },
  {
    id: "calendar-booking",
    label: "Calendar & Booking",
    shortTitle: "Calendar Booking Tools",
    format: "MCP JSON",
    description:
      "Meeting scheduling & slot lookup with missing conference_type/notify enums and RFC-3339 timestamps.",
    toolCount: FIXTURES["calendar-booking"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["calendar-booking"]!.before.tasks.length,
    beforeRate: FIXTURES["calendar-booking"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["calendar-booking"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["calendar-booking"]!.delta.overallDeltaPoints,
  },
  {
    id: "github-mcp",
    label: "GitHub PR & Issues",
    shortTitle: "GitHub MCP Server",
    format: "MCP JSON",
    description:
      "PR creation, issue filters & merge calls — shows honest 100% baseline with 0 unnecessary edits.",
    toolCount: FIXTURES["github-mcp"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["github-mcp"]!.before.tasks.length,
    beforeRate: FIXTURES["github-mcp"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["github-mcp"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["github-mcp"]!.delta.overallDeltaPoints,
  },
];

export function getFixture(specId: string): RecordedFixture | null {
  return FIXTURES[specId] ?? null;
}

export function getAllFixtures(): RecordedFixture[] {
  return Object.values(FIXTURES);
}
