import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseToolSpec } from "../src/lib/arena/parser";
import { generateTasksForSpec } from "../src/lib/arena/task-generator";

describe("generateTasksForSpec", () => {
  it.each([
    ["billing-openapi", "specs/billing-openapi.yaml"],
    ["github-mcp", "specs/github-mcp.json"],
    ["calendar-booking", "specs/calendar-booking.json"],
    ["deploy-ops-openapi", "specs/deploy-ops-openapi.yaml"],
  ])("returns 10 deterministic edge-case tasks for %s", (id, relPath) => {
    const raw = fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
    const spec = parseToolSpec(raw, id);
    const tasks = generateTasksForSpec(spec);
    expect(tasks).toHaveLength(10);
    const toolNames = new Set(spec.tools.map((t) => t.name));
    for (const task of tasks) {
      expect(toolNames.has(task.expectedTool)).toBe(true);
    }
  });

  it("synthesizes starter tasks for custom pasted specs", () => {
    const custom = parseToolSpec(
      JSON.stringify({
        name: "my-custom-mcp",
        tools: [
          {
            name: "send_email",
            description: "Send an email",
            inputSchema: {
              type: "object",
              required: ["to", "subject"],
              properties: {
                to: { type: "string", format: "email" },
                subject: { type: "string" },
              },
            },
          },
        ],
      }),
    );
    const tasks = generateTasksForSpec(custom);
    expect(tasks.length).toBeGreaterThanOrEqual(1);
    expect(tasks[0]?.expectedTool).toBe("send_email");
  });
});
