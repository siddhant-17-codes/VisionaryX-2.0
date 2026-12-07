import { useEffect, useState } from "react";
import client from "./client";
import { useServerStatus } from "./health";

// The footer and sidebar status. /api/status is cheap (the database is checked at
// most once a minute on the server), and it is polled only while the tab is visible.
const POLL_MS = 60000;

export const getStatus = () => client.get("/api/status", { timeout: 20000 }).then((r) => r.data);

export function useServiceStatus() {
  const server = useServerStatus();  // "unknown" | "waking" | "ready" | "offline"
  const [status, setStatus] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);

  useEffect(() => {
    if (server !== "ready") return undefined;
    let cancelled = false;
    const load = () => {
      if (document.visibilityState === "hidden") return;
      getStatus()
        .then((s) => { if (!cancelled) { setStatus(s); setCheckedAt(new Date()); } })
        .catch(() => { if (!cancelled) setStatus(null); });
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [server]);

  return { server, status, checkedAt };
}
