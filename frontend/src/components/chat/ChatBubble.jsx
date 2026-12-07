import { useState } from "react";
import toast from "react-hot-toast";
import AnswerText from "../answer/AnswerText";
import { CopyIcon } from "../icons/Icons";

/** One chat message. Yours is shown exactly as typed; the assistant's is markdown. */
export default function ChatBubble({ role, content, model = null, streaming = false }) {
  const [copied, setCopied] = useState(false);
  if (role === "user") {
    return (
      <div className="self-end max-w-[560px] bg-raised rounded-lg px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-wrap animate-fade-up">
        {content}
      </div>
    );
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(content); setCopied(true); setTimeout(() => setCopied(false), 1600); }
    catch { toast.error("Couldn’t copy. Select the text and copy it instead."); }
  };
  return (
    <article className="max-w-[720px] animate-fade-up" aria-busy={streaming}>
      {content
        ? <AnswerText text={content} />
        : <p className="m-0 text-[15px] text-muted" role="status">Writing…</p>}
      {streaming && content && <span className="inline-block w-2 h-4 align-middle bg-brand/70 animate-pulse ml-0.5" aria-hidden="true" />}
      {!streaming && content && (
        <div className="mt-2 flex items-center gap-4">
          <button type="button" className="btn-quiet px-0" onClick={copy}><CopyIcon />{copied ? "Copied" : "Copy"}</button>
          {model && <span className="font-mono text-[12px] text-dim">Answered by {model}</span>}
        </div>
      )}
    </article>
  );
}
