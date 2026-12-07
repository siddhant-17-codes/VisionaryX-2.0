import { afterEach, describe, expect, it, vi } from "vitest";
import { streamPost } from "./stream";

function sseResponse(chunks, init = {}) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" }, ...init });
}

const ev = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

describe("streamPost", () => {
  afterEach(() => vi.restoreAllMocks());

  it("calls a handler per event, even when events are split across chunks, and resolves with done", async () => {
    const all = ev("model", { model: "m" }) + ev("delta", { text: "Hel" }) + ev("delta", { text: "lo" }) + ev("done", { reply: "Hello" });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(sseResponse([all.slice(0, 17), all.slice(17, 60), all.slice(60)]));
    const deltas = [];
    const model = vi.fn();
    const done = await streamPost("/api/chat/stream", { message: "hi" }, { model, delta: (d) => deltas.push(d.text) });
    expect(model).toHaveBeenCalledWith({ model: "m" });
    expect(deltas.join("")).toBe("Hello");
    expect(done).toEqual({ reply: "Hello" });
  });

  it("sends the browser's client id with the question", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(sseResponse([ev("done", {})]));
    await streamPost("/x", { a: 1 });
    const [, init] = fetch.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(init.headers["X-Client-Id"]).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(JSON.parse(init.body)).toEqual({ a: 1 });
  });

  it("turns a JSON error before streaming into an ApiError with the reset time", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      JSON.stringify({ error: "quota", type: "LLMQuotaError", retry_after: 3600 }), { status: 429 }));
    await expect(streamPost("/x", {})).rejects.toMatchObject({ status: 429, type: "LLMQuotaError", retryAfter: 3600 });
  });

  it("turns an error event mid-stream into an ApiError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(sseResponse([ev("delta", { text: "a" }) + ev("error", { error: "busy", type: "LLMUnavailableError" })]));
    await expect(streamPost("/x", {})).rejects.toMatchObject({ status: 503, type: "LLMUnavailableError" });
  });

  it("reports a stream that ends without an answer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(sseResponse([ev("delta", { text: "a" })]));
    await expect(streamPost("/x", {})).rejects.toMatchObject({ type: "StreamCut" });
  });

  it("reports an unreachable server as a network error", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(streamPost("/x", {})).rejects.toMatchObject({ status: 0, type: "NetworkError" });
  });
});
