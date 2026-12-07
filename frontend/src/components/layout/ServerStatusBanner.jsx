import { useHolding, useServerStatus, wakeServer } from "../../api/health";
import { SignalIcon } from "../feedback/Notice";

/** A slim bar under the header while the free server is starting or can't be reached.
 *  Questions asked meanwhile are held by the page and sent once it is up. */
export default function ServerStatusBanner() {
  const status = useServerStatus();
  const holding = useHolding();
  if (status !== "waking" && status !== "offline") return null;
  if (status === "waking" && holding) return null;
  const waking = status === "waking";

  return (
    <div role="status" aria-live="polite"
         className="flex items-center gap-3 px-4 sm:px-7 py-2.5 border-b border-rule bg-panel flex-shrink-0 animate-fade-up">
      <SignalIcon kind={waking ? "wait" : "bad"} size={22} />
      <p className="m-0 flex-1 min-w-0 text-[14px] text-muted">
        <span className="text-ink font-medium">{waking ? "Waking up the server." : "Can't reach the server."}</span>{" "}
        {waking
          ? "Free hosting sleeps when idle; this usually takes under a minute. You can start typing."
          : "It may still be starting, or your connection dropped."}
      </p>
      {!waking && <button type="button" className="btn-outline py-1.5 text-[14px]" onClick={() => wakeServer()}>Try again</button>}
    </div>
  );
}
