import client from "./client";
import { streamPost } from "./stream";

export const sendMessage = (message, history = [], chatSessionId = null) =>
  client
    .post("/api/chat", { message, history, chat_session_id: chatSessionId })
    .then((r) => r.data); // { reply, model, saved }

/** handlers.model({model}), .delta({text}); resolves with { reply, model, saved }. */
export const streamChat = (message, history = [], chatSessionId = null, handlers = {}, options = {}) =>
  streamPost("/api/chat/stream", { message, history, chat_session_id: chatSessionId }, handlers, options);
