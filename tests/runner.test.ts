import { afterEach, describe, expect, it, vi } from "vitest";
import { invokeModelForToolCall } from "../src/lib/arena/runner";

describe("ollama provider adapter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls /api/chat with think:false and parses tool_calls object arguments", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        message: {
          tool_calls: [
            {
              function: {
                name: "create_invoice",
                arguments: { customer_id: "cus_1", amount: 4950, currency: "usd", due_date: "2027-01-15" },
              },
            },
          ],
        },
        prompt_eval_count: 100,
        eval_count: 25,
      }),
    } as Response);

    const call = await invokeModelForToolCall(
      { id: "qwen3.5:9b", label: "Ollama qwen3.5:9b", provider: "ollama", model: "qwen3.5:9b" },
      { ollamaBaseUrl: "http://127.0.0.1:11434" },
      [
        {
          name: "create_invoice",
          description: "Create invoice",
          inputSchema: { type: "object", properties: {} },
        },
      ],
      "Bill cus_1 $49.50",
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.think).toBe(false);
    expect(parsedBody.model).toBe("qwen3.5:9b");

    expect(call?.toolName).toBe("create_invoice");
    expect(call?.arguments.amount).toBe(4950);
    expect(call?.inputTokens).toBe(100);
    expect(call?.outputTokens).toBe(25);
  });
});
