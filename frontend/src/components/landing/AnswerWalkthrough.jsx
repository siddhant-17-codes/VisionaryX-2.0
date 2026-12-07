import { useState } from "react";
import { AlertIcon, ArrowLeftIcon, ArrowRightIcon } from "../icons/Icons";

/* "How an answer is made", shown on the sample files themselves. Pick a step and
 * the nine passages of the two sample files change to what that step did to them.
 * Everything here comes from a real run of the live app (7 Dec 2026): the passage
 * list, which ones matched, which were kept, the numbers and the answer text. */

const QUESTION = "When will the new cold-storage building open, and what will it cost?";

// The nine passages the chunker makes from the sample files, in file order.
// `n` is the source number the answer used; `found` = matched by the search.
const FILES = [
  {
    name: "annual_report_2025.pdf",
    passages: [
      { id: "p1", label: "p. 1" },
      { id: "p2", label: "p. 2" },
      { id: "p3", label: "p. 3" },
      { id: "p4", label: "p. 4", found: true, n: 3, cited: true },
    ],
  },
  {
    name: "cold_storage_plan.docx",
    passages: [
      { id: "title", label: "Title", found: true, dropped: true },
      { id: "purpose", label: "Purpose", found: true, n: 1 },
      { id: "schedule", label: "Schedule", found: true, n: 2, cited: true },
      { id: "budget", label: "Budget", found: true, n: 4, cited: true },
      { id: "contacts", label: "Contacts" },
    ],
  },
];

export const STEPS = [
  {
    name: "Split",
    text: "Text is cut into 1,000-character passages that overlap by 150, keeping page numbers and headings.",
    result: "2 files became 9 passages: 4 PDF pages and 5 Word sections.",
  },
  {
    name: "Index",
    text: "Each passage gets a Gemini embedding in a FAISS index, plus a keyword index of the same passages.",
    result: "All 9 can now be found two ways: by meaning, and by the exact words in them.",
  },
  {
    name: "Find",
    text: "Matches by meaning and by exact words are merged, so names and numbers are not missed.",
    result: "5 passages matched both ways. 4 were close enough to keep; the title was dropped.",
  },
  {
    name: "Answer",
    text: "Gemini answers from those passages only and numbers each claim to the passage it used.",
    result: "The answer cites 3 of the 4 passages it read. Purpose was read but not needed.",
  },
  {
    name: "Fall back",
    text: "If every model is out of quota, you still get the best-matching passages, cited.",
    result: "No model available? You get passages 1 to 4 as written, each with its source.",
  },
];

/** How one passage looks at a given step (0-based). */
function tileState(p, step) {
  if (step < 2) return "plain";
  if (!p.found) return "missed";
  if (p.dropped) return "dropped";
  if (step === 3 && p.cited) return "cited";
  return "kept";
}

const TILE = {
  plain: "border-line bg-panel text-ink",
  missed: "border-rule bg-transparent text-dim/60",
  dropped: "border-dashed border-edge bg-transparent text-dim",
  kept: "border-matched/70 bg-matched/10 text-ink",
  cited: "border-brand bg-brand/15 text-ink",
};

function Tile({ p, step }) {
  const state = tileState(p, step);
  const numbered = step >= 3 && p.n;
  return (
    <li className={`relative rounded-md border px-2.5 pt-2 pb-2.5 min-h-[76px] flex flex-col transition-colors duration-300 ${TILE[state]}`}>
      <span className="flex items-center justify-between gap-1 text-[12px] leading-none">
        <span className="font-medium truncate">{p.label}</span>
        {numbered && (
          <span className={`font-mono text-[11px] ${state === "cited" ? "text-brand" : "text-matched"}`}>{p.n}</span>
        )}
      </span>
      {/* faint lines of text: the passage itself */}
      <span aria-hidden="true" className="mt-2 flex flex-col gap-[5px] opacity-50">
        <span className="h-[3px] rounded-full bg-current opacity-40 w-full" />
        <span className="h-[3px] rounded-full bg-current opacity-40 w-[82%]" />
        <span className="h-[3px] rounded-full bg-current opacity-40 w-[64%]" />
      </span>
      <span className="mt-auto pt-2 text-[11px] leading-none text-dim min-h-[11px]">
        {step === 1 && (
          <span className="flex gap-1.5" aria-label="indexed by meaning and by words">
            <span className="rounded-sm bg-raised px-1 py-0.5 text-muted">meaning</span>
            <span className="rounded-sm bg-raised px-1 py-0.5 text-muted">words</span>
          </span>
        )}
        {step >= 2 && state === "dropped" && "dropped"}
        {step === 2 && state === "kept" && "meaning + words"}
        {step === 3 && state === "kept" && "read, not cited"}
        {step === 3 && state === "cited" && <span className="text-brand">cited</span>}
      </span>
    </li>
  );
}

function Board({ step, id, labelledBy }) {
  return (
    <div id={id} role="tabpanel" aria-labelledby={labelledBy}
      className="rounded-xl border border-line bg-panel/60 p-4 sm:p-5">
      <p className="m-0 text-[13px] text-dim">
        {step >= 2 ? <>Question: <span className="text-muted">{QUESTION}</span></> : "The two sample files"}
      </p>

      <div className="mt-4 flex flex-col gap-4">
        {FILES.map((f) => (
          <div key={f.name}>
            <p className="m-0 mb-2 font-mono text-[12px] text-muted">{f.name}</p>
            <ul className="list-none m-0 p-0 grid grid-cols-3 sm:grid-cols-5 gap-2">
              {f.passages.map((p) => <Tile key={p.id} p={p} step={step} />)}
            </ul>
          </div>
        ))}
      </div>

      {step === 3 && (
        <p className="m-0 mt-4 rounded-lg bg-raised px-4 py-3 text-[15px] leading-relaxed">
          The new cold-storage building is due to open on{" "}
          <span className="whitespace-nowrap">1 September 2026<Cite n={2} />.</span> It will cost{" "}
          <span className="whitespace-nowrap">600,000 credits<Cite n={3} /><Cite n={4} />.</span>
        </p>
      )}
      {step === 4 && (
        <p className="m-0 mt-4 rounded-lg bg-raised px-4 py-3 text-[14px] leading-relaxed text-muted flex gap-2.5">
          <AlertIcon className="text-wait flex-shrink-0 mt-[3px]" />
          <span>
            <span className="text-ink">The free daily AI limit is used up.</span> These passages match your
            question best: 1 Purpose, 2 Schedule, 3 report p. 4, 4 Budget.
          </span>
        </p>
      )}

      <p className="m-0 mt-4 pt-3 border-t border-rule text-[14px] leading-normal text-ink/90">{STEPS[step].result}</p>
    </div>
  );
}

function Cite({ n }) {
  return <span className="cite cursor-default hover:bg-transparent" aria-label={`source ${n}`}>{n}</span>;
}

export default function AnswerWalkthrough() {
  const [step, setStep] = useState(0);
  const last = STEPS.length - 1;

  return (
    <div className="flex flex-wrap gap-x-14 gap-y-8 items-start">
      <div className="flex-[0_1_380px] min-w-0">
        <ol role="tablist" aria-label="Steps" aria-orientation="vertical" className="list-none m-0 p-0 flex flex-col gap-1">
          {STEPS.map((s, i) => {
            const active = i === step;
            return (
              <li key={s.name}>
                <button
                  type="button" role="tab" id={`how-tab-${i}`} aria-selected={active} aria-controls="how-panel"
                  onClick={() => setStep(i)}
                  className={`w-full text-left rounded-lg px-3.5 py-3 grid grid-cols-[1.25rem_1fr] gap-x-3 transition-colors duration-150 ${
                    active ? "bg-raised" : "hover:bg-panel"}`}
                >
                  <span className={`font-display text-[17px] font-semibold leading-6 ${active ? "text-brand" : "text-dim"}`}>{i + 1}</span>
                  <span>
                    <span className={`block text-[16px] font-semibold leading-6 ${active ? "text-ink" : "text-muted"}`}>{s.name}</span>
                    <span className={`block text-[14.5px] leading-normal mt-0.5 ${active ? "text-muted" : "text-dim"} ${active ? "" : "hidden lg:block"}`}>{s.text}</span>
                  </span>
                </button>
                {/* On phones the board opens under the step you picked. */}
                {active && (
                  <div className="lg:hidden mt-2 mb-3">
                    <Board step={step} id="how-panel-mobile" labelledBy={`how-tab-${i}`} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="hidden lg:block flex-[1_1_520px] min-w-0 lg:sticky lg:top-20">
        <Board step={step} id="how-panel" labelledBy={`how-tab-${step}`} />
        <div className="mt-3 flex items-center justify-between text-[13px] text-dim">
          <span>Step {step + 1} of {STEPS.length}, from a real run on the sample files</span>
          <span className="flex gap-1.5">
            <button type="button" aria-label="Previous step" className="icon-btn disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent" disabled={step === 0}
              onClick={() => setStep(step - 1)}><ArrowLeftIcon /></button>
            <button type="button" aria-label="Next step" className="icon-btn disabled:opacity-40 disabled:cursor-default disabled:hover:bg-transparent" disabled={step === last}
              onClick={() => setStep(step + 1)}><ArrowRightIcon /></button>
          </span>
        </div>
      </div>
    </div>
  );
}
