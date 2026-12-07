import client from "./client";
import { streamPost } from "./stream";

// { session_id, questions, files, skipped: [{filename, reason}], saved }
/** addTo: the index these files join (Add files in an open conversation). */
export const uploadPDFs = (files, chatSessionId = null, addTo = null) => {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  if (chatSessionId) form.append("chat_session_id", chatSessionId);
  if (addTo) form.append("add_to", addTo);
  return client.post("/api/pdf/upload", form).then((r) => r.data);
};

/** Takes one file out of a conversation's files. Same shape as uploadPDFs. */
export const removePDF = (sessionId, filename, chatSessionId = null) =>
  client.post("/api/pdf/remove", { session_id: sessionId, filename, chat_session_id: chatSessionId }).then((r) => r.data);

/** The two sample files, already indexed on the server: same shape as uploadPDFs. */
export const openSamples = (chatSessionId = null) =>
  client.post("/api/pdf/sample", { chat_session_id: chatSessionId }).then((r) => r.data);

export const queryPDF = (sessionId, question, history = [], chatSessionId = null) =>
  client
    .post("/api/pdf/query", { session_id: sessionId, question, history, chat_session_id: chatSessionId })
    .then((r) => r.data);

/** Streams the answer: handlers.retrieval(trace), .model({model}), .delta({text}).
 *  Resolves with the full answer (same shape as queryPDF). */
export const streamPDF = (sessionId, question, history = [], chatSessionId = null, handlers = {}, options = {}) =>
  streamPost("/api/pdf/query/stream",
    { session_id: sessionId, question, history, chat_session_id: chatSessionId }, handlers, options);
