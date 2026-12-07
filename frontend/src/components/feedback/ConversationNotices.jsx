import { useEffect, useState } from "react";
import { parseApiError } from "../../utils/errorHandler";
import Notice from "./Notice";

/** "Starting the server · 18 s": shown while a question waits for a sleeping server. */
export function WakingNotice({ onCancel }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <Notice kind="wait" progress title={`Starting the server · ${seconds} s`}
            actions={onCancel && <button type="button" className="btn-outline py-1.5 text-[14px]" onClick={onCancel}>Cancel</button>}>
      Free hosting sleeps when nobody is using it. This usually takes under a minute.
      Your question will send as soon as it’s ready.
    </Notice>
  );
}

/** The error after a question, as a Notice with the one action that helps. */
export function ErrorNotice({ error, retryIn, onRetry, onCancelRetry, onReupload }) {
  if (!error) return null;
  const p = parseApiError(error);

  if (p.type === "ratelimit" && retryIn != null) {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-2.5 text-[14px] text-muted animate-fade-up">
        <span aria-hidden="true" className="w-2 h-2 rounded-full bg-wait" />
        Busy for a moment. Sending again in <span className="font-mono text-ink">{retryIn} s</span>
        <button type="button" className="btn-quiet underline underline-offset-[3px]" onClick={onCancelRetry}>Cancel</button>
      </div>
    );
  }

  let actions = null;
  if (p.reupload && onReupload) actions = <button type="button" className="btn-primary py-2 text-[14px]" onClick={onReupload}>Add the files again</button>;
  else if (p.retryable && onRetry) actions = <button type="button" className="btn-primary py-2 text-[14px]" onClick={onRetry}>Try again</button>;

  return (
    <Notice kind={p.kind} title={p.title} actions={actions} live="assertive">
      {p.message}{p.guidance && !actions ? ` ${p.guidance}` : ""}
    </Notice>
  );
}

/** One line at the top of a conversation when the database can't save it. */
export function NotSavingNotice({ onDismiss }) {
  return (
    <Notice kind="wait" compact onDismiss={onDismiss}>
      <span className="text-ink font-medium">Not saving this chat.</span> Answers still work. Copy anything you
      want to keep; saving resumes automatically.
    </Notice>
  );
}
