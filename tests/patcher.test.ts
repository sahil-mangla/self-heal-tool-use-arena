import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseToolSpec } from "../src/lib/arena/parser";
import { generateAutoPatch } from "../src/lib/arena/patcher";
import { generateTasksForSpec } from "../src/lib/arena/task-generator";
import { validateToolCall } from "../src/lib/arena/validator";

const billingRaw = fs.readFileSync(
  path.join(process.cwd(), "specs/billing-openapi.yaml"),
  "utf-8",
);
const billingSpec = parseToolSpec(billingRaw, "billing-openapi");
const billingTasks = generateTasksForSpec(billingSpec);

describe("generateAutoPatch", () => {
  it("adds missing enums, formats, examples, and mutual exclusion notes while keeping schema safe", () => {
    const t1 = billingTasks.find((t) => t.id === "bill-01")!;
    const t3 = billingTasks.find((t) => t.id === "bill-03")!;

    const traces = [
      validateToolCall(t1, "m1", billingSpec.tools, {
        toolName: "create_invoice",
        arguments: {
          customer_id: "cus_1",
          amount: 49,
          currency: "USD",
          due_date: "Jan 15 2027",
          collection_method: "auto",
        },
        latencyMs: 100,
      }),
      validateToolCall(t3, "m1", billingSpec.tools, {
        toolName: "create_invoice",
        arguments: {
          customer_id: "cus_2",
          amount: 20000,
          currency: "usd",
          due_date: "2027-03-10",
          discount_percent: 15,
          discount_amount_cents: 3000,
        },
        latencyMs: 100,
      }),
    ];

    const patch = generateAutoPatch(billingSpec, billingTasks, traces);

    // Safety invariants must hold
    expect(patch.safetyCheck.validJsonSchema).toBe(true);
    expect(patch.safetyCheck.requiredFieldsPreserved).toBe(true);
    expect(patch.safetyCheck.typesPreserved).toBe(true);
    expect(patch.safetyCheck.issues).toHaveLength(0);

    // Check concrete edits landed on the patched schema
    const invoiceTool = patch.patchedSpec.tools.find((t) => t.name === "create_invoice")!;
    expect(invoiceTool.inputSchema.properties?.currency?.enum).toEqual(["usd", "eur", "gbp"]);
    expect(invoiceTool.inputSchema.properties?.due_date?.format).toBe("date");
    expect(invoiceTool.inputSchema.properties?.discount_percent?.description).toMatch(
      /Mutually exclusive/i,
    );

    // Required fields must still exist
    expect(invoiceTool.inputSchema.required).toEqual(
      billingSpec.tools.find((t) => t.name === "create_invoice")!.inputSchema.required,
    );

    // Unified diff emitted
    expect(patch.unifiedDiff).toContain("@@");
    expect(patch.unifiedDiff).toContain('"currency"');
    expect(patch.edits.length).toBeGreaterThanOrEqual(4);
  });
});
