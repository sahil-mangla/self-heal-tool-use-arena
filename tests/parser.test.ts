import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseToolSpec } from "../src/lib/arena/parser";

const root = process.cwd();

describe("parseToolSpec", () => {
  it("parses billing-openapi.yaml into 3 normalized tools", () => {
    const raw = fs.readFileSync(path.join(root, "specs/billing-openapi.yaml"), "utf-8");
    const spec = parseToolSpec(raw, "billing-openapi");
    expect(spec.id).toBe("billing-openapi");
    expect(spec.format).toBe("openapi-yaml");
    expect(spec.tools.map((t) => t.name)).toEqual([
      "create_invoice",
      "issue_refund",
      "update_subscription",
    ]);
    expect(spec.tools[0]?.source).toEqual({ method: "POST", path: "/invoices" });
    expect(spec.tools[0]?.inputSchema.required).toContain("customer_id");
  });

  it("parses github-mcp.json into 3 normalized tools", () => {
    const raw = fs.readFileSync(path.join(root, "specs/github-mcp.json"), "utf-8");
    const spec = parseToolSpec(raw, "github-mcp");
    expect(spec.format).toBe("mcp-json");
    expect(spec.tools.map((t) => t.name)).toEqual([
      "create_pull_request",
      "list_issues",
      "merge_pull_request",
    ]);
  });

  it("parses calendar-booking.json into 3 normalized tools", () => {
    const raw = fs.readFileSync(path.join(root, "specs/calendar-booking.json"), "utf-8");
    const spec = parseToolSpec(raw, "calendar-booking");
    expect(spec.format).toBe("mcp-json");
    expect(spec.tools.map((t) => t.name)).toEqual([
      "schedule_meeting",
      "reschedule_event",
      "find_available_slots",
    ]);
  });

  it("parses deploy-ops-openapi.yaml into 3 normalized tools", () => {
    const raw = fs.readFileSync(path.join(root, "specs/deploy-ops-openapi.yaml"), "utf-8");
    const spec = parseToolSpec(raw, "deploy-ops-openapi");
    expect(spec.format).toBe("openapi-yaml");
    expect(spec.tools.map((t) => t.name)).toEqual([
      "trigger_deployment",
      "rollback_release",
      "create_incident",
    ]);
  });

  it("throws clear error on empty or unrecognized input", () => {
    expect(() => parseToolSpec("   ")).toThrow(/empty/i);
    expect(() => parseToolSpec(JSON.stringify({ hello: "world" }))).toThrow(/Unrecognized/);
  });
});
