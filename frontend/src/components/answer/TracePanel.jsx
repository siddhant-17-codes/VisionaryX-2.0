import { useId, useState } from "react";
import { ChevronIcon } from "../icons/Icons";
import { sourceLabel } from "./sources";

const MATCH = { both: "both", meaning: "meaning", words: "words" };

/** "How this answer was found": every passage the search read, how closely it matched,
 *  which were passed to the model, which the answer cited, and which model wrote it. */
export default function TracePanel({ retrieval, citations = [], model, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  if (!retrieval?.passages?.length) return null;

  const cited = new Set(citations.filter((c) => c.cited).map((c) => c.number));
  const read = retrieval.passages.length;
  const none = cited.size === 0;  // the files didn't hold the answer: say what was checked

  return (
    <section className="mt-4 border border-rule rounded-lg bg-panel">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
              className="w-full flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-left
                         bg-transparent border-0 cursor-pointer text-[14px] text-ink">
        <span className="flex items-center gap-2">
          <ChevronIcon className={`transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
          {none ? "What was checked" : "How this answer was found"}
        </span>
        <span className="font-mono text-[12px] text-muted">
          {read} read · {none ? "none had the answer" : `${cited.size} cited`}{model ? ` · ${model}` : ""}
        </span>
      </button>

      {open && (
        <div id={id} className="px-4 pb-4 animate-fade-up">
          <ul className="flex flex-col gap-2 font-mono text-[12px] m-0 p-0 list-none">
            {retrieval.passages.map((p, i) => {
              const isCited = p.number != null && cited.has(p.number);
              const bar = isCited ? "bg-matched" : p.kept ? "bg-matched-soft" : "bg-unused";
              return (
                <li key={i} className={`flex items-center gap-3 ${isCited ? "text-ink" : "text-dim"}`}>
                  <span className={`w-4 flex-shrink-0 ${isCited ? "text-brand" : ""}`}>{isCited ? p.number : "·"}</span>
                  <span className="w-[150px] sm:w-[250px] flex-shrink-0 truncate" title={sourceLabel(p)}>{sourceLabel(p, { short: true })}</span>
                  <span className="flex-1 h-1.5 rounded-full bg-rule overflow-hidden" aria-hidden="true">
                    <span className={`block h-full rounded-full origin-left animate-bar-grow ${bar}`}
                          style={{ width: `${Math.max(6, Math.round(p.strength * 100))}%`, animationDelay: `${i * 50}ms` }} />
                  </span>
                  <span className="w-16 flex-shrink-0 text-right text-muted">{MATCH[p.match]}</span>
                </li>
              );
            })}
          </ul>
          {model && (
            <div className="mt-3.5 flex flex-wrap gap-2 font-mono text-[12px]">
              <span className="px-2 py-1 rounded-[5px] bg-ok/15 text-[#8FD9AE]">{model} · answered</span>
            </div>
          )}
          {none && (
            <p className="mt-3.5 mb-0 text-[13px] leading-relaxed text-muted">
              These are the closest passages in your files, and none of them answers the question. If the answer is
              in a scanned page or an image, its text can’t be read from the file.
            </p>
          )}
          <p className="mt-3 mb-0 text-[13px] leading-relaxed text-dim">
            {retrieval.mode === "keywords"
              ? "Meaning search was unavailable just now, so passages were matched by exact words only. "
              : ""}
            Bar length shows how closely a passage matched. “Both” means it matched by meaning and by exact words;
            grey passages were read but not used.
          </p>
        </div>
      )}
    </section>
  );
}
