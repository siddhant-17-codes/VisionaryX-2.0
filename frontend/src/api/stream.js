import { ApiError, API_BASE } from "./client";
import { getClientId } from "../utils/clientId";

// Reads the backend's server-sent events (see backend/routers/streaming.py).
// fetch() is used instead of EventSource because the question is a POST body.
// Errors found before streaming (404, 429, 503) arrive as normal JSON responses and
// reject with the same ApiError as every other call.

const STATUS_FOR_TYPE = { LLMQuotaError: 429, LLMUnavailableError: 503, UpstreamTimeoutError: 504 };

function parseBlock(block) {
  let name = "message";
  const data = [];
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  return { name, data: JSON.parse(data.join("\n")) };
}

/** POST `body` to `path` and call handlers[eventName](data) as events arrive.
 *  Resolves with the "done" event's data. */
export async function streamPost(path, body, handlers = {}, { signal } = {}) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Client-Id": getClientId() },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError("Could not reach the server.");
  }

  if (!res.ok) {
    let data = {};
    try { data = await res.json(); } catch { /* not JSON */ }
    const retryAfter = Number(res.headers.get("retry-after")) || data.retry_after || null;
    const message = typeof data.error === "string" ? data.error
      : typeof data.detail === "string" ? data.detail : "Something went wrong. Please try again.";
    throw new ApiError(message, { status: res.status, type: data.type || "HttpError", retryAfter });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const event = parseBlock(buffer.slice(0, cut));
      buffer = buffer.slice(cut + 2);
      if (!event) continue;
      if (event.name === "error") {
        const { error, type } = event.data;
        throw new ApiError(error, { status: STATUS_FOR_TYPE[type] || 502, type });
      }
      handlers[event.name]?.(event.data);
      if (event.name === "done") return event.data;
    }
    if (done) break;
  }
  throw new ApiError("The answer was cut off before it finished.", { status: 502, type: "StreamCut" });
}
