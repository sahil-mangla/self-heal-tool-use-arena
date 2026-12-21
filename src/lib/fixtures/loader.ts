import billingFixture from "./billing-openapi.json";
import deployOpsFixture from "./deploy-ops-openapi.json";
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
  "deploy-ops-openapi": deployOpsFixture as unknown as RecordedFixture,
  "calendar-booking": calendarFixture as unknown as RecordedFixture,
};

export const PRELOADED_SPECS: SpecMeta[] = [
  {
    id: "billing-openapi",
    label: "Stripe-like Billing",
    shortTitle: "Acme Billing API",
    format: "OpenAPI 3.0 YAML",
    description:
      "Invoices, refunds, and subscriptions with vague cent/dollar amounts, missing enums, and nested address keys.",
    toolCount: FIXTURES["billing-openapi"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["billing-openapi"]!.before.tasks.length,
    beforeRate: FIXTURES["billing-openapi"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["billing-openapi"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["billing-openapi"]!.delta.overallDeltaPoints,
  },
  {
    id: "deploy-ops-openapi",
    label: "Deploy & Incident Ops",
    shortTitle: "Cloud Deploy Ops API",
    format: "OpenAPI 3.0 YAML",
    description:
      "Deployments, rollbacks, and incidents with missing env/severity enums, #channel patterns, and omitted required modes.",
    toolCount: FIXTURES["deploy-ops-openapi"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["deploy-ops-openapi"]!.before.tasks.length,
    beforeRate: FIXTURES["deploy-ops-openapi"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["deploy-ops-openapi"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["deploy-ops-openapi"]!.delta.overallDeltaPoints,
  },
  {
    id: "calendar-booking",
    label: "Calendar & Booking",
    shortTitle: "Calendar Booking Tools",
    format: "MCP JSON",
    description:
      "Meeting scheduling and slot lookup with missing conference_type/notify enums and RFC-3339 timestamps.",
    toolCount: FIXTURES["calendar-booking"]!.patch.originalSpec.tools.length,
    taskCount: FIXTURES["calendar-booking"]!.before.tasks.length,
    beforeRate: FIXTURES["calendar-booking"]!.delta.beforeOverallRate,
    afterRate: FIXTURES["calendar-booking"]!.delta.afterOverallRate,
    deltaPoints: FIXTURES["calendar-booking"]!.delta.overallDeltaPoints,
  },
];

export function getFixture(specId: string): RecordedFixture | null {
  return FIXTURES[specId] ?? null;
}

export function getAllFixtures(): RecordedFixture[] {
  return Object.values(FIXTURES);
}
