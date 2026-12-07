import { useCallback, useEffect, useRef, useState } from "react";
import { streamChat } from "../api/chat";
import { ApiError } from "../api/client";
import { holdQuestion, serverStatus, wakeServer } from "../api/health";
import { createSession, deleteSession, getSession } from "../api/sessions";
import { parseApiError } from "../utils/errorHandler";
import { isNotFound, notifyError } from "../utils/notify";

const STORAGE_KEY = "vx_active_chat_session";

/** General chat, streamed. Same free-hosting behaviour as Documents: a question asked
 *  while the server sleeps is held, "busy" resends by itself, failed saves are flagged. */
export function useChat(restoreSessionId = null, fresh = null) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState("idle");  // idle | waking | thinking | writing
  const [error, setError] = useState(null);
  const [retryIn, setRetryIn] = useState(null);
  const [notSaving, setNotSaving] = useState(false);
  const [sessionTitle, setTitle] = useState(null);
  const sessionRef = useRef(null);
  const lastInput = useRef("");
  const abortRef = useRef(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]); setError(null); setRetryIn(null); setNotSaving(false); setTitle(null);
    localStorage.removeItem(STORAGE_KEY);
    sessionRef.current = null;  // the next message starts a new session
  }, []);

  useEffect(() => { if (fresh) clear(); }, [fresh, clear]);

  useEffect(() => {
    if (fresh) return;
    const existing = restoreSessionId || localStorage.getItem(STORAGE_KEY);
    if (!existing) return;  // a session is created with the first message, never on page load
    getSession(existing).then((s) => {
      sessionRef.current = s.id;
      setMessages(s.messages || []);
      setTitle(s.title !== "New chat" ? s.title : null);
      localStorage.setItem(STORAGE_KEY, s.id);
    }).catch((e) => {
      localStorage.removeItem(STORAGE_KEY);
      if (!isNotFound(e)) notifyError(e, "Couldn’t load your last conversation.", "session-restore");
    });
  }, [restoreSessionId, fresh]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const ensureSession = async () => {
    if (sessionRef.current) return sessionRef.current;
    try {
      const s = await createSession("chat");
      sessionRef.current = s.id;
      localStorage.setItem(STORAGE_KEY, s.id);
      window.dispatchEvent(new Event("vx:sessions-changed"));
    } catch {
      setNotSaving(true);
    }
    return sessionRef.current;
  };

  const doSend = useCallback(async (text, base) => {
    lastInput.current = text;
    setError(null); setRetryIn(null);
    const updated = [...base, { role: "user", content: text }];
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
      setPhase("thinking");
      const sessionId = await ensureSession();
      const history = base.map(({ role, content }) => ({ role, content }));
      let draft = { role: "assistant", content: "", streaming: true };
      const show = (patch) => { draft = { ...draft, ...patch }; setMessages([...updated, draft]); };
      const final = await streamChat(text, history, sessionId, {
        model: ({ model }) => { setPhase("writing"); show({ model }); },
        delta: ({ text: piece }) => show({ content: draft.content + piece }),
      }, { signal: controller.signal });
      show({ content: final.reply, model: final.model, streaming: false });
      window.dispatchEvent(new Event("vx:sessions-changed"));  // the title is set by the first turn
      if (!sessionTitle && base.length === 0) setTitle(text.length > 50 ? `${text.slice(0, 50)}…` : text);
      setNotSaving(!sessionId || final.saved === false);
    } catch (e) {
      if (e?.name === "AbortError") return;
      // A first message that never got an answer leaves no empty "New chat" behind.
      if (base.length === 0 && sessionRef.current) {
        deleteSession(sessionRef.current).catch(() => {});
        sessionRef.current = null;
        localStorage.removeItem(STORAGE_KEY);
        window.dispatchEvent(new Event("vx:sessions-changed"));
      }
      setMessages(updated);
      setError(e);
      const parsed = parseApiError(e);
      if (parsed.type === "ratelimit") setRetryIn(parsed.retryAfter);
    } finally {
      setLoading(false); setPhase("idle");
    }
  }, [sessionTitle]);

  const send = useCallback((text) => {
    if (!text.trim() || loading) return;
    doSend(text, messagesRef.current);
  }, [loading, doSend]);

  const retry = useCallback(() => {
    if (!lastInput.current) return;
    const current = messagesRef.current;
    doSend(lastInput.current, current.at(-1)?.role === "user" ? current.slice(0, -1) : current);
  }, [doSend]);

  useEffect(() => {
    if (retryIn == null) return undefined;
    if (retryIn <= 0) { setRetryIn(null); retry(); return undefined; }
    const t = setTimeout(() => setRetryIn((s) => (s == null ? null : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [retryIn, retry]);

  const cancel = () => { abortRef.current?.abort(); setRetryIn(null); setLoading(false); setPhase("idle"); };

  return { messages, loading, phase, error, retryIn, notSaving, send, retry, cancel, clear, sessionTitle,
           dismissNotSaving: () => setNotSaving(false) };
}
