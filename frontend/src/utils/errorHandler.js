// Classifies on the HTTP status and the backend's error `type` (see ApiError in
// api/client.js), never on message text. Every string here is written for visitors:
// say what happened, what still works, and when or how it gets better.
//
// `kind` picks the Notice look: wait (sorts itself out), limit (back at a known time),
// bad (one action fixes it). `resumesAt` is a Date when the backend said when.
import { inSeconds, localTime } from "./time";

const WAKE_NOTE = "The free server sleeps when nobody is using it and can take up to a minute to wake up.";

export function parseApiError(error) {
  const status = error?.status;
  const type = error?.type;
  const msg = error?.message || "";
  const resumesAt = error?.retryAfter ? inSeconds(error.retryAfter) : null;

  if (type === "NetworkError") {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return offline ? {
      type: "offline", kind: "wait", title: "You’re offline",
      message: "Your question is kept. Send it again when your connection is back.",
      guidance: "Check your connection, then try again.", retryable: true,
    } : {
      type: "network", kind: "wait", title: "The server isn’t answering yet",
      message: `${WAKE_NOTE} It may also be your connection.`,
      guidance: "Wait a moment, then try again. Your question is kept.", retryable: true,
    };
  }
  if (type === "Timeout" || status === 504) {
    return {
      type: "timeout", kind: "wait", title: "That took too long",
      message: status === 504 ? "The AI service didn’t answer in time." : `No answer in time. ${WAKE_NOTE}`,
      guidance: "Try again; the next attempt is usually much faster.", retryable: true,
    };
  }
  if (status === 429 && type === "LLMQuotaError") {
    const when = resumesAt ? localTime(resumesAt) : "the daily reset (midnight Pacific time)";
    return {
      type: "quota", kind: "limit", title: `AI answers are back at ${when}`,
      message: "The free daily AI limit is used up. Your question is still here; ask again after the reset.",
      guidance: "Come back after the reset.", retryable: false, resumesAt,
    };
  }
  if (status === 429) {
    const wait = error.retryAfter ? `${error.retryAfter} seconds` : "a few seconds";
    return {
      type: "ratelimit", kind: "wait", title: "Busy for a moment",
      message: "Too many questions in the last minute.",
      guidance: `Wait ${wait}, then try again.`, retryable: true, retryAfter: error.retryAfter || 10,
    };
  }
  if (type === "StorageUnavailableError") {
    return {
      type: "storage", kind: "wait", title: "Your saved files can’t be reached right now",
      message: "The database is briefly unavailable. Nothing is lost.",
      guidance: "Try again in a minute.", retryable: true,
    };
  }
  if (type === "SessionNotFoundError") {
    return {
      type: "expired", kind: "bad", title: "These files are no longer on the server",
      message: "The answers above are still here. Add the files again to keep asking.",
      guidance: "Add the files again.", retryable: false, reupload: true,
    };
  }
  if (type === "StreamCut") {
    return {
      type: "unavailable", kind: "wait", title: "The answer stopped part-way",
      message: "The connection to the AI service dropped while it was writing.",
      guidance: "Ask again; it usually completes the second time.", retryable: true,
    };
  }
  if (status === 502 || status === 503) {
    return {
      type: "unavailable", kind: "wait", title: "The AI service is busy",
      message: msg || "The AI model is temporarily unavailable.",
      guidance: "This is usually brief. Try again in a minute.", retryable: true,
    };
  }
  if (status >= 500) {
    return {
      type: "server", kind: "bad", title: "Something went wrong on the server",
      message: "It wasn’t anything you did, and there’s nothing to change on your end.",
      guidance: "Try again. If it keeps happening, start a new chat.", retryable: true,
    };
  }
  if (status >= 400) {
    return {
      type: "request", kind: "bad",
      title: status === 413 ? "That file is too large" : status === 404 ? "Not found" : "That couldn’t be processed",
      message: msg,
      guidance: status === 404 ? "Start a new chat or add the files again." : "Change the file or message and try again.",
      retryable: false,
    };
  }
  return {
    type: "unknown", kind: "bad", title: "Something went wrong",
    message: msg || "An unexpected error occurred.",
    guidance: "Please try again.", retryable: true,
  };
}
