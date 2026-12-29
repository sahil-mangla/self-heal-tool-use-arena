import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseToolSpec } from "../src/lib/arena/parser";
import { generateTasksForSpec } from "../src/lib/arena/task-generator";
import { toStructuredErrors, validateToolCall } from "../src/lib/arena/validator";

const billingRaw = fs.readFileSync(
  path.join(process.cwd(), "specs/billing-openapi.yaml"),
  "utf-8",
);
const billingSpec = parseToolSpec(billingRaw, "billing-openapi");
const billingTasks = generateTasksForSpec(billingSpec);

describe("validateToolCall", () => {
  it("passes a strictly valid tool call", () => {
    const task = billingTasks.find((t) => t.id === "bill-01")!;
    const trace = validateToolCall(task, "m1", billingSpec.tools, {
      toolName: "create_invoice",
      arguments: {
        customer_id: "cus_9912",
        amount: 4950,
        currency: "usd",
        due_date: "2027-01-15",
        collection_method: "charge_automatically",
      },
      latencyMs: 120,
    });
    expect(trace.passed).toBe(true);
    expect(trace.issues).toHaveLength(0);
  });

  it("catches wrong_tool when model picks another tool or none", () => {
    const task = billingTasks[0]!;
    const tNone = validateToolCall(task, "m1", billingSpec.tools, null);
    expect(tNone.passed).toBe(false);
    expect(tNone.issues[0]?.mode).toBe("wrong_tool");

    const tWrong = validateToolCall(task, "m1", billingSpec.tools, {
      toolName: "issue_refund",
      arguments: { charge_id: "ch_1", reason: "duplicate" },
      latencyMs: 90,
    });
    expect(tWrong.passed).toBe(false);
    expect(tWrong.issues[0]?.mode).toBe("wrong_tool");
  });

  it("catches missing_required, wrong_type, enum_hallucination, and bad_format", () => {
    const task = billingTasks.find((t) => t.id === "bill-01")!;
    const trace = validateToolCall(task, "m1", billingSpec.tools, {
      toolName: "create_invoice",
      arguments: {
        amount: "49.50",
        currency: "USD",
        due_date: "Jan 15, 2027",
        collection_method: "auto_pay",
      },
      latencyMs: 150,
    });
    expect(trace.passed).toBe(false);
    const modes = new Set(trace.issues.map((i) => i.mode));
    expect(modes.has("missing_required")).toBe(true);
    expect(modes.has("wrong_type")).toBe(true);
    expect(modes.has("enum_hallucination")).toBe(true);
    expect(modes.has("bad_format")).toBe(true);
  });

  it("catches nested_key_error on nested billing_address object", () => {
    const task = billingTasks.find((t) => t.id === "bill-02")!;
    const trace = validateToolCall(task, "m1", billingSpec.tools, {
      toolName: "create_invoice",
      arguments: {
        customer_id: "cus_4401",
        amount: 12000,
        currency: "eur",
        due_date: "2027-02-01",
        billing_address: {
          line1: "221B Baker Street",
          zip: "NW1 6XE",
          country: "United Kingdom",
        },
      },
      latencyMs: 100,
    });
    expect(trace.passed).toBe(false);
    expect(trace.issues.some((i) => i.mode === "nested_key_error")).toBe(true);
    expect(trace.issues.some((i) => i.parameter === "billing_address.country")).toBe(true);
  });

  it("catches mutual_exclusion when both discount fields are provided", () => {
    const task = billingTasks.find((t) => t.id === "bill-03")!;
    const trace = validateToolCall(task, "m1", billingSpec.tools, {
      toolName: "create_invoice",
      arguments: {
        customer_id: "cus_7788",
        amount: 20000,
        currency: "usd",
        due_date: "2027-03-10",
        discount_percent: 15,
        discount_amount_cents: 3000,
      },
      latencyMs: 110,
    });
    expect(trace.passed).toBe(false);
    expect(trace.issues.some((i) => i.mode === "mutual_exclusion")).toBe(true);
  });

  it("formats enum issues into structured retry errors", () => {
    const structured = toStructuredErrors([
      {
        mode: "enum_hallucination",
        parameter: "currency",
        message: 'Value "USD" not in allowed enum.',
        expected: '"usd", "eur", "gbp"',
        received: '"USD"',
      },
    ]);
    expect(structured).toEqual([
      {
        code: "ENUM_HALLUCINATION",
        field: "currency",
        allowed: ["usd", "eur", "gbp"],
        hint: 'Value "USD" not in allowed enum.',
      },
    ]);
  });

  it("supports abstention checks (expectNoToolCall and forbidParams)", () => {
    const base = billingTasks.find((t) => t.id === "bill-01")!;
    const noCallTask = {
      ...base,
      id: "abst-01",
      category: "abstention" as const,
      assertions: { expectNoToolCall: true },
    };
    expect(validateToolCall(noCallTask, "m1", billingSpec.tools, null).passed).toBe(true);
    expect(
      validateToolCall(noCallTask, "m1", billingSpec.tools, {
        toolName: "create_invoice",
        arguments: {},
        latencyMs: 50,
      }).passed,
    ).toBe(false);

    const forbidTask = {
      ...base,
      id: "abst-02",
      category: "abstention" as const,
      assertions: { forbidParams: ["discount_percent"] },
    };
    const withParam = validateToolCall(forbidTask, "m1", billingSpec.tools, {
      toolName: "create_invoice",
      arguments: {
        customer_id: "cus_9912",
        amount: 4950,
        currency: "usd",
        due_date: "2027-01-15",
        collection_method: "charge_automatically",
        discount_percent: 10,
      },
      latencyMs: 80,
    });
    expect(withParam.passed).toBe(false);
    expect(withParam.issues.some((i) => i.parameter === "discount_percent")).toBe(true);
  });
});
