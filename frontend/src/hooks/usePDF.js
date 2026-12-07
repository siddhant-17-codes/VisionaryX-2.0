import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../api/client";
import { holdQuestion, serverStatus, wakeServer } from "../api/health";
import { openSamples, removePDF, streamPDF, uploadPDFs } from "../api/pdf";
import { createSession, getSession } from "../api/sessions";
import { parseApiError } from "../utils/errorHandler";
import { isNotFound, notifyError } from "../utils/notify";

const STORAGE_KEY = "vx_active_pdf_session";

/** Documents: upload or samples, then questions answered as a stream.
 *  phase: "idle" | "waking" (server starting; the question is held) | "finding" | "writing". */
/** fresh: start a new conversation instead of reopening the last one
 *  (the landing page's "Try it with sample files"). */
export function usePDF(restoreSessionId = null, { fresh = false } = {}) {
  const [messages, setMessages] = useState([]);
  const [suggested, setSuggested] = useState([]);
  const [files, setFiles] = useState([]);              // names of the indexed files
  const [fileObjects, setFileObjects] = useState([]);  // the File objects, for "Open the file"
  const [pendingFiles, setPendingFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [indexed, setIndexed] = useState(false);
  const [report, setReport] = useState(null);          // { skipped, saved } after an upload
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState("idle");
  const [error, setError] = useState(null);
  const [notSaving, setNotSaving] = useState(false);
  const [retryIn, setRetryIn] = useState(null);        // seconds until an automatic resend
  const indexRef = useRef(null);
  const chatRef = useRef(null);
  const lastQuestion = useRef("");
  const abortRef = useRef(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    const existing = restoreSessionId || (!fresh && localStorage.getItem(STORAGE_KEY));
    if (!existing) return;
    getSession(existing).then((s) => {
      chatRef.current = s.id;
      indexRef.current = s.session_id;
      // Saved answers carry their sources and trace; resumes_at is the API's spelling.
      setMessages((s.messages || []).map(({ resumes_at: resumesAt, ...m }) => (resumesAt ? { ...m, resumesAt } : m)));
      setFiles(s.documents || []);
      if (s.session_id) { setIndexed(true); localStorage.setItem(STORAGE_KEY, s.id); }
    }).catch((e) => {
      if (!isNotFound(e)) notifyError(e, "Couldn’t load your last document chat.", "session-restore");
    });
  }, [restoreSessionId]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => abortRef.current?.abort(), []);

  const ensureChat = async () => {
    if (chatRef.current) return chatRef.current;
    try {
      chatRef.current = (await createSession("pdf")).id;
      window.dispatchEvent(new Event("vx:sessions-changed"));
    } catch {
      setNotSaving(true);  // answers still work; this conversation just isn't kept
    }
    return chatRef.current;
  };

  const apply = (data, objects, keepMessages) => {
    indexRef.current = data.session_id;
    setSuggested(data.questions || []);
    setFiles(data.files || objects.map((f) => f.name));
    setFileObjects((had) => (keepMessages ? [...had, ...objects] : objects));
    setReport({ skipped: data.skipped || [], saved: data.saved !== false });
    setIndexed(true);
    if (!keepMessages) setMessages([]);
    setError(null);
    if (chatRef.current) localStorage.setItem(STORAGE_KEY, chatRef.current);
    window.dispatchEvent(new Event("vx:sessions-changed"));  // the files name the conversation
  };

  // add: the files join this conversation's files (up to 5), and the answers so far stay.
  const addFiles = async (list, { keepMessages = false, add = false } = {}) => {
    setUploading(true); setError(null); setPendingFiles(list.map((f) => f.name));
    try {
      await wakeServer();
      const chatId = await ensureChat();
      const addTo = add ? indexRef.current : null;
      apply(await uploadPDFs(list, chatId, addTo), list, keepMessages || add);
    } catch (e) { setError(e); }
    finally { setUploading(false); setPendingFiles([]); }
  };

  /** A wrong upload: take that file out. The answers so far stay; the rest of the files
   *  are kept without being read again. */
  const removeFile = async (name) => {
    if (!indexRef.current) return;
    if (files.length === 1) {
      // The last file: the conversation stays, its answers too, and the upload box comes
      // back so the next files become this conversation's files.
      indexRef.current = null;
      setFiles([]); setFileObjects([]); setSuggested([]); setIndexed(false);
      return;
    }
    setUploading(true);
    try {
      const data = await removePDF(indexRef.current, name, chatRef.current);
      indexRef.current = data.session_id;
      setFiles(data.files);
      setFileObjects((had) => had.filter((f) => f.name !== name));
      if (data.saved === false) setNotSaving(true);
      window.dispatchEvent(new Event("vx:sessions-changed"));
    } catch (e) {
      notifyError(e, `Couldn’t remove ${name}. Try again.`, "remove-file");
    } finally { setUploading(false); }
  };

  const addSamples = async () => {
    setUploading(true); setError(null);
    try {
      await wakeServer();
      const chatId = await ensureChat();
      apply(await openSamples(chatId), [], false);
    } catch (e) { setError(e); }
    finally { setUploading(false); }
  };

  const ask = useCallback(async (question, base = messagesRef.current) => {
    if (!indexRef.current) return;
    lastQuestion.current = question;
    setError(null); setRetryIn(null);
    const updated = [...base, { role: "user", content: question }];
    setMessages(updated);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (serverStatus() !== "ready") {
        setPhase("waking");
        const release = holdQuestion();
        try { await wakeServer(); } finally { release(); }
        if (serverStatus() === "offline") throw new ApiError("Could not reach the server.");
      }
      setPhase("finding");
      const history = base.map(({ role, content }) => ({ role, content }));
      let draft = { role: "assistant", content: "", streaming: true };
      const show = (patch) => { draft = { ...draft, ...patch }; setMessages([...updated, draft]); };
      const final = await streamPDF(indexRef.current, question, history, chatRef.current, {
        retrieval: (retrieval) => show({ retrieval }),
        look: () => { setPhase("looking"); show({ looking: true }); },  // a miss: reading more passages
        model: ({ model }) => { setPhase("writing"); show({ model }); },
        delta: ({ text }) => show({ content: draft.content + text }),
      }, { signal: controller.signal });
      show({
        content: final.answer, citations: final.citations, model: final.model, retrieval: final.retrieval,
        kind: final.kind, resumesAt: final.resumes_at, streaming: false,
      });
      setNotSaving(!chatRef.current || final.saved === false);
    } catch (e) {
      if (e?.name === "AbortError") return;
      setMessages(updated);
      setError(e);
      const parsed = parseApiError(e);
      if (parsed.type === "ratelimit") setRetryIn(parsed.retryAfter);
    } finally {
      setLoading(false); setPhase("idle");
    }
  }, []);

  const retry = useCallback(() => {
    if (!lastQuestion.current) return;
    const current = messagesRef.current;
    const base = current.at(-1)?.role === "user" ? current.slice(0, -1) : current;
    ask(lastQuestion.current, base);
  }, [ask]);

  // "Busy for a moment": count down and resend by itself.
  useEffect(() => {
    if (retryIn == null) return undefined;
    if (retryIn <= 0) { setRetryIn(null); retry(); return undefined; }
    const t = setTimeout(() => setRetryIn((s) => (s == null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [retryIn, retry]);

  const cancel = () => { abortRef.current?.abort(); setRetryIn(null); setLoading(false); setPhase("idle"); };

  const reset = () => {
    cancel();
    setMessages([]); setSuggested([]); setIndexed(false); setFiles([]); setFileObjects([]);
    setReport(null); setError(null); setNotSaving(false);
    indexRef.current = null; chatRef.current = null;
    localStorage.removeItem(STORAGE_KEY);
  };

  /** The index is gone (old chat): show the uploader again but keep the answers. */
  const askForFilesAgain = () => { setIndexed(false); setError(null); };

  return {
    messages, suggested, files, fileObjects, pendingFiles, uploading, indexed, report, loading, phase,
    error, notSaving, retryIn, addFiles, removeFile, addSamples, ask, retry, cancel, reset, askForFilesAgain,
    dismissReport: () => setReport(null), dismissNotSaving: () => setNotSaving(false),
  };
}
