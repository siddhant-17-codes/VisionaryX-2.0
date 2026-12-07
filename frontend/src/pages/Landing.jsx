import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { wakeServer } from "../api/health";
import Footer from "../components/layout/Footer";
import Navbar from "../components/layout/Navbar";

// The example in the hero is the sample files' real answer. The bar lengths are
// illustrative; in the workspace they come from the search itself.
// "How an answer is made", told with what each step did for the sample question.
// Real numbers from the sample files: 4 PDF pages + 5 Word sections = 9 passages.
const STEPS = [
  ["Split", "Text is cut into 1,000-character passages that overlap by 150, keeping page numbers and headings.",
   "9 passages from 2 files"],
  ["Index", "Each passage gets a Gemini embedding in a FAISS index, plus a keyword index of the same passages.",
   "searchable by meaning and by exact words"],
  ["Find", "Matches by meaning and by exact words are merged, so names and numbers are not missed.",
   "up to 5 of the 9 kept for the question"],
  ["Answer", "Gemini answers from those passages only and numbers each claim to the passage it used.",
   "each sentence ends with its source, like [2]"],
  ["Fall back", "If every model is out of quota, you still get the best-matching passages, cited.",
   "never an empty error"],
];

const SAFEGUARDS = [
  ["It wakes while you read", "Opening any page starts the server. A question asked early is held and sent once it is ready."],
  ["Another model steps in", "When one Gemini model is busy or out of quota, the next one answers, and the answer says which."],
  ["Limits come with a time", "A paused feature shows when it will be back, in your own time zone."],
  ["Your files stay yours", "No account needed. Each browser gets a private ID, and only it can see its files and chats."],
];

function Cite({ n }) {
  return <span className="cite cursor-default hover:bg-transparent" aria-label={`source ${n}`}>{n}</span>;
}

export default function Landing() {
  const howRef = useRef(null);
  // Start waking the free server while the visitor reads, so the workspace is ready sooner.
  useEffect(() => { wakeServer(); }, []);

  return (
    <div className="bg-ground min-h-screen">
      <Navbar onHowClick={() => howRef.current?.scrollIntoView({ behavior: "smooth" })} />

      <main>
        <section className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-10 sm:pt-14 xl:pt-16 pb-16 sm:pb-20 flex flex-wrap gap-x-12 gap-y-12 items-center">
          <div className="flex-[1_1_500px] min-w-0">
            <h1 className="m-0 font-display text-[40px] sm:text-[52px] xl:text-[56px] leading-[1.03] font-semibold tracking-[-0.035em]">
              Answers with<br />their working shown.
            </h1>
            <p className="m-0 mt-5 text-[17px] sm:text-[18px] leading-relaxed text-muted max-w-[29em]">
              Ask questions about your PDF and Word files. Every sentence of the answer points to the page or
              section it came from, so you can read the source instead of trusting the summary.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/workspace/pdf" className="btn-primary text-[16px] px-5 py-3">Open workspace</Link>
              <Link to="/workspace/pdf" state={{ samples: true }} className="btn-outline text-[16px] px-5 py-3">Try it with sample files</Link>
            </div>
            <p className="m-0 mt-4 text-[14px] text-dim">Samples: an apple co-op’s annual report and project plan. No sign-up.</p>
          </div>
          <SourceFigure />
        </section>

        <section className="border-t border-rule" aria-labelledby="tools">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 mb-8">
              <h2 id="tools" className="m-0 font-display text-[30px] sm:text-[32px] font-semibold tracking-[-0.02em]">One workspace, four tools</h2>
              <p className="m-0 text-[16px] text-muted max-w-[30em]">Documents is the core. The other three share the same history, the same free-hosting safeguards and the same model fallback.</p>
            </div>
            <div className="flex flex-wrap gap-4">
              <ToolCard to="/workspace/pdf" title="Documents" tech="FAISS · BM25 · Gemini" wide
                        text="Add up to 5 PDF or Word files, 10 MB each, and ask across all of them. Answers cite the file and the page or section.">
                <div className="flex flex-wrap gap-3 mt-1">
                  <div className="flex-[1_1_220px] bg-ground border border-rule rounded-lg p-3.5 flex flex-col gap-2 font-mono text-[12px]">
                    <span className="text-dim">files</span>
                    <span className="flex justify-between gap-2"><span className="truncate">annual_report_2025.pdf</span><span className="text-[#8FD9AE]">ready</span></span>
                    <span className="flex justify-between gap-2"><span className="truncate">lumen_ridge_cold_storage_plan.docx</span><span className="text-[#8FD9AE]">ready</span></span>
                  </div>
                  <div className="flex-[1_1_220px] bg-ground border border-rule rounded-lg p-3.5">
                    <span className="font-mono text-[12px] text-dim"><span className="text-brand">2</span> · plan.docx · Budget</span>
                    <p className="m-0 mt-2 font-serif text-[16px] leading-[1.5]">The approved budget is <mark className="bg-brand/20 text-ink rounded-sm px-0.5">600,000 credits</mark>: 410,000 for the building…</p>
                  </div>
                </div>
              </ToolCard>
              <ToolCard to="/workspace/chat" title="Chat" tech="Gemini" text="A general assistant that keeps the last 40 messages in mind.">
                <div className="mt-auto flex flex-col gap-2 text-[14px]">
                  <span className="self-end bg-raised rounded-lg px-3 py-2">Explain FAISS in one line</span>
                  <span className="self-start border border-rule bg-ground rounded-lg px-3 py-2 text-muted">A library for fast nearest-neighbour search over vectors.</span>
                </div>
              </ToolCard>
              <ToolCard to="/workspace/image" title="Images" tech="Gemini vision" text="Ask about a photo, chart or screenshot, or leave the question empty for a full description.">
                <div className="flex gap-3 items-center">
                  <span aria-hidden="true" className="w-[110px] h-[76px] flex-shrink-0 bg-ground border border-rule rounded-lg flex items-end gap-1.5 p-2.5">
                    {[30, 55, 85, 60].map((h, i) => <span key={i} className={`flex-1 rounded-sm ${i === 2 ? "bg-matched" : "bg-matched-soft"}`} style={{ height: `${h}%` }} />)}
                  </span>
                  <span className="text-[14px] text-muted">“Which month had the biggest harvest?”</span>
                </div>
              </ToolCard>
              <ToolCard to="/workspace/generate" title="Generate" tech="FLUX.1 schnell" text="Describe a picture and download it as a PNG, within a shared free daily allowance.">
                <div className="flex gap-3 items-center">
                  <span className="flex-1 border border-edge bg-ground rounded-lg px-3 py-2.5 text-[14px] text-muted">An apple orchard at dawn, watercolour</span>
                  <span aria-hidden="true" className="w-[76px] h-[76px] flex-shrink-0 rounded-lg bg-gradient-to-br from-[#2B3A3A] via-matched-soft to-[#C97B4A]" />
                </div>
              </ToolCard>
            </div>
          </div>
        </section>

        <section ref={howRef} id="how" className="border-t border-rule bg-side scroll-mt-16" aria-labelledby="how-title">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-20 flex flex-wrap gap-x-14 gap-y-8">
            <div className="flex-[0_1_340px]">
              <h2 id="how-title" className="m-0 font-display text-[30px] sm:text-[32px] font-semibold tracking-[-0.02em] leading-[1.12]">How an answer is made</h2>
              <p className="m-0 mt-3.5 text-[16px] leading-relaxed text-muted">
                The same five steps run for every question. On the right, what each one did for the sample question
                about the cold-storage building. Open “How this answer was found” under any answer to see them for yours.
              </p>
            </div>
            <ol className="flex-[1_1_560px] min-w-0 list-none m-0 p-0 border-t border-rule">
              {STEPS.map(([name, text, example], i) => (
                <li key={name} className="grid grid-cols-[2.25rem_1fr] sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,15rem)] gap-x-4 gap-y-1 py-4 border-b border-rule">
                  <span className="font-display text-[20px] font-semibold text-brand leading-7">{i + 1}</span>
                  <div>
                    <h3 className="m-0 text-[16px] font-semibold leading-7">{name}</h3>
                    <p className="m-0 mt-0.5 text-[15px] leading-normal text-muted">{text}</p>
                  </div>
                  <p className="col-start-2 sm:col-start-3 m-0 mt-1 sm:mt-0 sm:pt-1 text-[14px] leading-normal text-ink/80 italic font-serif">{example}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-rule" aria-labelledby="hosting">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-20 flex flex-wrap gap-10">
            <div className="flex-[0_1_320px]">
              <h2 id="hosting" className="m-0 font-display text-[30px] sm:text-[32px] font-semibold tracking-[-0.02em] leading-[1.12]">Built to keep working on free hosting</h2>
              <p className="m-0 mt-3.5 text-[16px] leading-relaxed text-muted">Free servers sleep and free quotas run out. VisionaryX says what is happening and what still works.</p>
            </div>
            <dl className="flex-[1_1_520px] min-w-0 m-0 grid gap-x-9 gap-y-7 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
              {SAFEGUARDS.map(([t, d]) => (
                <div key={t}><dt className="font-semibold text-[16px]">{t}</dt><dd className="m-0 mt-1.5 text-[15px] leading-normal text-muted">{d}</dd></div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

function ToolCard({ to, title, tech, text, wide = false, children }) {
  return (
    <Link to={to} className={`card p-6 flex flex-col gap-3.5 min-w-0 transition-colors duration-150 hover:border-edge
                              ${wide ? "flex-[2_1_560px]" : "flex-[1_1_320px]"}`}>
      <span className="flex justify-between gap-3">
        <span className="font-display text-[22px] font-semibold">{title}</span>
        <span className="font-mono text-[12px] text-dim pt-1.5">{tech}</span>
      </span>
      <span className="text-[15px] leading-normal text-muted max-w-[34em]">{text}</span>
      {children}
    </Link>
  );
}


/** The hero picture: a page of a real sample file with the cited passage marked, and
 *  the answer that cites it. It shows the product's point, an answer you can check
 *  against its source. The text is the sample files' own. */
function SourceFigure() {
  return (
    <figure className="flex-[1_1_480px] min-w-0 m-0 relative lg:h-[380px]" aria-label="An answer and the page it cites">
      {/* the second file, peeking out behind */}
      <div aria-hidden="true" className="hidden lg:block absolute right-0 top-0 w-[78%] h-[200px] rounded-xl border border-rule bg-[#13171D] rotate-[2deg] origin-top-right" />
      <article className="relative lg:absolute lg:right-3 lg:top-4 lg:w-[84%] rounded-xl border border-line bg-panel shadow-[0_24px_60px_-28px_rgba(0,0,0,.8)]">
        <header className="flex items-center justify-between gap-3 px-5 py-3 border-b border-rule text-[13px]">
          <span className="flex items-center gap-2 min-w-0">
            <span className="cite cursor-default hover:bg-transparent flex-shrink-0" aria-label="source 2">2</span>
            <span className="text-ink truncate">lumen_ridge_cold_storage_plan.docx</span>
          </span>
          <span className="text-dim flex-shrink-0">Section: Budget</span>
        </header>
        <div className="px-5 pt-4 pb-4 lg:pb-16 font-serif text-[16px] sm:text-[17px] leading-[1.65] text-muted">
          <p className="m-0 text-ink font-semibold font-sans text-[15px] mb-1.5">Budget</p>
          <p className="m-0">
            The approved budget is{" "}
            <mark className="bg-brand/20 text-ink rounded-sm px-0.5 -mx-0.5 box-decoration-clone">600,000 credits</mark>:
            {" "}410,000 for the building, 150,000 for the cooling system and 40,000 contingency.
          </p>
        </div>
      </article>
      <article className="relative mt-4 lg:mt-0 lg:absolute lg:left-0 lg:bottom-0 lg:w-[68%] rounded-xl border border-edge bg-raised p-5 shadow-[0_24px_60px_-24px_rgba(0,0,0,.9)]">
        <p className="m-0 text-[13px] text-dim">When will the new cold-storage building open, and what will it cost?</p>
        <p className="m-0 mt-2.5 text-[16px] leading-[1.65]">
          It is due to open on <span className="whitespace-nowrap"><strong className="font-semibold">1 September 2026</strong><Cite n={1} />.</span> The approved
          budget is <span className="whitespace-nowrap"><strong className="font-semibold">600,000 credits</strong><Cite n={2} />.</span>
        </p>
      </article>
    </figure>
  );
}
