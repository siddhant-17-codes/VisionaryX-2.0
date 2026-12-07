import { useState } from "react";
import toast from "react-hot-toast";
import { localTime } from "../../utils/time";
import Notice from "../feedback/Notice";
import { CopyIcon, SearchIcon } from "../icons/Icons";
import AnswerText from "./AnswerText";
import TracePanel from "./TracePanel";
import { sourceLabel } from "./sources";

const stripMarkers = (text) => text.replace(/\s?\[\d+(?:\s*[,;]\s*\d+)*\]/g, "");

/** One answer about the documents: text with citation buttons, then the trace.
 *  A "passages" answer (every model out of quota) shows the passages themselves. */
export default function DocAnswer({ message, active, onCite, phase }) {
  const { content, citations = [], model, retrieval, kind, resumesAt, streaming } = message;
  const numbers = new Set(citations.filter((c) => c.cited).map((c) => c.number));
  // While streaming, citations aren't known yet: let every number the trace kept be clickable later.
  const [copied, setCopied] = useState(false);

  if (kind === "passages") {
    return (
      <Notice kind="limit" title={resumesAt ? `Written answers are back at ${localTime(resumesAt)}` : "Written answers are paused"}>
        The free daily AI limit is used up. These passages match your question best:
        <ol className="list-none m-0 mt-3 p-0 flex flex-col gap-3 border-t border-rule pt-3">
          {citations.map((c) => (
            <li key={c.number}>
              <div className="font-mono text-[12px] text-dim"><span className="text-brand">{c.number}</span> · {sourceLabel(c)}</div>
              <p className="m-0 mt-1 font-serif text-[16px] leading-[1.55] text-ink whitespace-pre-line line-clamp-6">{c.chunk}</p>
            </li>
          ))}
        </ol>
      </Notice>
    );
  }

  // Even a second, wider look found nothing. Not an error and not a claim that the file
  // lacks it: say what happened, show the closest passages, and leave the conversation open.
  if (kind === "not_found") {
    return (
      <article className="max-w-[720px] animate-fade-up">
        <p className="m-0 flex gap-2.5 text-[16px] leading-relaxed text-ink">
          <SearchIcon className="text-muted flex-shrink-0 mt-[5px]" />
          <span>{content}</span>
        </p>
        {citations.length > 0 && (
          <details className="mt-3 ml-[26px] group">
            <summary className="cursor-pointer text-[14px] text-muted hover:text-ink list-none flex items-center gap-1.5">
              <span className="transition-transform group-open:rotate-90" aria-hidden="true">›</span>
              Closest passages ({citations.length})
            </summary>
            <ol className="list-none m-0 mt-3 p-0 flex flex-col gap-3 border-l border-rule pl-4">
              {citations.map((c) => (
                <li key={c.number}>
                  <div className="font-mono text-[12px] text-dim">{sourceLabel(c)}</div>
                  <p className="m-0 mt-1 font-serif text-[15px] leading-[1.55] text-muted whitespace-pre-line line-clamp-4">{c.chunk}</p>
                </li>
              ))}
            </ol>
          </details>
        )}
      </article>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(stripMarkers(content));
      setCopied(true); setTimeout(() => setCopied(false), 1600);
    } catch { toast.error("Couldn’t copy. Select the text and copy it instead."); }
  };

  return (
    <article className="max-w-[720px] animate-fade-up" aria-busy={streaming}>
      {content ? (
        <AnswerText text={content} numbers={streaming ? null : numbers} active={active} onCite={onCite} />
      ) : (
        <p className="m-0 text-[15px] text-muted" role="status">
          {message.looking ? "Nothing yet. Reading more of your files…"
            : phase === "writing" ? "Writing the answer…" : retrieval ? `Read ${retrieval.passages.length} passages. Writing the answer…` : "Finding the passages…"}
        </p>
      )}
      {streaming && content && <span className="inline-block w-2 h-4 align-middle bg-brand/70 animate-pulse ml-0.5" aria-hidden="true" />}
      {!streaming && content && (
        <div className="mt-2 flex items-center gap-4">
          <button type="button" className="btn-quiet px-0" onClick={copy}><CopyIcon />{copied ? "Copied" : "Copy"}</button>
          {model && <span className="font-mono text-[12px] text-dim">Answered by {model}</span>}
        </div>
      )}
      {retrieval && !streaming && <TracePanel retrieval={retrieval} citations={citations} model={model} />}
    </article>
  );
}
