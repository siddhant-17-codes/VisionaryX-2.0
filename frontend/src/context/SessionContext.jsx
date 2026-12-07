import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createSession, deleteSession, listSessions } from "../api/sessions";
import { isNotFound, notifyError } from "../utils/notify";

const SessionContext = createContext(null);
const REFRESH_MS = 30000;

export function SessionProvider({ children }) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [loading, setLoading] = useState(false);
  // When the history can't load, the sidebar says so in place; no toast every 30 s.
  const [historyError, setHistoryError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSessions(await listSessions());
      setHistoryError(false);
    } catch {
      setHistoryError(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, REFRESH_MS);
    // Pages announce new or renamed conversations so the list updates at once.
    window.addEventListener("vx:sessions-changed", refresh);
    return () => { clearInterval(interval); window.removeEventListener("vx:sessions-changed", refresh); };
  }, [refresh]);

  const newSession = useCallback(async (mode = "chat") => {
    setLoading(true);
    try {
      const session = await createSession(mode);
      setActiveSessionId(session.id);
      await refresh();
      return session;
    } catch (e) {
      notifyError(e, "Couldn’t start a new conversation.", "session-create");
      return null;
    } finally {
      setLoading(false);
    }
  }, [refresh]);

  const removeSession = useCallback(async (id) => {
    try {
      await deleteSession(id);
    } catch (e) {
      if (!isNotFound(e)) {
        notifyError(e, "Couldn’t delete that conversation.", "session-delete");
        return;
      }
    }
    if (activeSessionId === id) setActiveSessionId(null);
    await refresh();
  }, [activeSessionId, refresh]);

  return (
    <SessionContext.Provider value={{
      sessions, historyError, activeSessionId, setActiveSessionId, newSession, removeSession, refresh, loading,
    }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSessionContext = () => {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionContext must be inside SessionProvider");
  return ctx;
};
