import { useEffect, useRef } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon, ExternalIcon } from "../icons/Icons";
import { sharedTerms, splitOnTerms } from "./sources";

/** The passage behind a citation. Beside the conversation on wide screens; a bottom
 *  sheet on phones (`sheet`). Words and figures shared with the answer are marked. */
export default function SourcePanel({ citations, active, onChange, onClose, answer = "", fileFor, sheet = false }) {
  const list = citations.filter((c) => c.cited);
  const index = list.findIndex((c) => c.number === active);
  const current = list[index];
  const closeRef = useRef(null);

  useEffect(() => {
    if (!sheet) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, onClose]);

  if (!current) return null;
  const terms = sharedTerms(answer, current.chunk);
  const file = fileFor?.(current.source);
  const go = (step) => onChange(list[(index + step + list.length) % list.length].number);
  const where = current.section ? `Section: ${current.section}` : current.page > 0 ? `Page ${current.page}` : null;

  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="m-0 text-[14px] font-medium text-muted">Source {index + 1} of {list.length}</h2>
        <div className="flex gap-1.5">
          {list.length > 1 && <>
            <button type="button" className="icon-btn w-8 h-8" aria-label="Previous source" onClick={() => go(-1)}><ArrowLeftIcon size={14} /></button>
            <button type="button" className="icon-btn w-8 h-8" aria-label="Next source" onClick={() => go(1)}><ArrowRightIcon size={14} /></button>
          </>}
          {onClose && <button ref={closeRef} type="button" className="icon-btn w-8 h-8" aria-label="Close source" onClick={onClose}><CloseIcon size={14} /></button>}
        </div>
      </div>
      <div>
        <div className="font-mono text-[13px] text-ink break-all"><span className="text-brand">{current.number}</span> · {current.source || "Document"}</div>
        {where && <div className="mt-0.5 text-[13px] text-muted">{where}</div>}
      </div>
      <p className="m-0 font-serif text-[17px] leading-[1.6] text-ink whitespace-pre-line">
        {splitOnTerms(current.chunk, terms).map((piece, i) =>
          piece.hit ? <mark key={i} className="bg-brand/20 text-ink rounded-sm px-0.5">{piece.text}</mark> : piece.text)}
      </p>
      {terms.length > 0 && <p className="m-0 text-[13px] leading-relaxed text-dim">Marked: words and figures that also appear in the answer.</p>}
      {file && (
        <button type="button" className="btn-quiet text-brand self-start px-0" onClick={() => window.open(URL.createObjectURL(file), "_blank")}>
          Open the file <ExternalIcon />
        </button>
      )}
    </>
  );

  if (sheet) {
    return (
      <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={`Source ${index + 1} of ${list.length}`}>
        <div className="absolute inset-0 bg-black/45 animate-fade-up" onClick={onClose} aria-hidden="true" />
        <section className="absolute inset-x-0 bottom-0 max-h-[78vh] overflow-y-auto bg-panel border-t border-edge
                            rounded-t-2xl px-5 pt-2.5 pb-[max(24px,env(safe-area-inset-bottom))] flex flex-col gap-3.5 animate-sheet-up">
          <div className="w-10 h-1 rounded-full bg-edge mx-auto mb-1.5" aria-hidden="true" />
          {body}
        </section>
      </div>
    );
  }
  return (
    <aside aria-label="Source" className="flex flex-col gap-3.5 p-6 bg-side border-l border-rule overflow-y-auto">
      {body}
    </aside>
  );
}
