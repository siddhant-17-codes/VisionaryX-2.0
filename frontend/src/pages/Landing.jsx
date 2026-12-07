import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { wakeServer } from "../api/health";
import Footer from "../components/layout/Footer";
import Navbar from "../components/layout/Navbar";

// The example in the hero is the sample files' real answer. The bar lengths are
// illustrative; in the workspace they come from the search itself.
const TRACE = [
  { n: 1, label: "plan.docx · Schedule", width: 94, cited: true },
  { n: 2, label: "plan.docx · Budget", width: 89, cited: true },
  { n: null, label: "plan.docx · Purpose", width: 78, kept: true },
  { n: null, label: "report.pdf · p. 4", width: 70, kept: true },
  { n: null, label: "report.pdf · p. 2", width: 36 },
];

const STEPS = [
  ["split", "Text is cut into 1,000-character passages that overlap by 150, keeping page numbers and headings."],
  ["index", "Each passage gets a Gemini embedding in a FAISS index, plus a keyword index of the same passages."],
  ["find", "Matches by meaning and by exact words are merged, so names and numbers are not missed."],
  ["answer", "Gemini answers from those passages only and numbers each claim to the passage it used."],
  ["fall back", "If every model is out of quota, you still get the best-matching passages, cited."],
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
        <section className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-16 sm:pt-20 pb-16 sm:pb-20 flex flex-wrap gap-12 items-center">
          <div className="flex-[1_1_400px] min-w-0">
            <h1 className="m-0 font-display text-[42px] sm:text-[58px] leading-[1.02] font-semibold tracking-[-0.035em]">
              Answers with<br />their working shown.
            </h1>
            <p className="m-0 mt-6 text-[18px] leading-relaxed text-muted max-w-[28em]">
              Ask questions about your PDF and Word files. Every answer is numbered back to its source, and you can see
              which passages were read, which were used, and which model wrote it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/workspace/pdf" className="btn-primary text-[16px] px-5 py-3">Open workspace</Link>
              <Link to="/workspace/pdf" state={{ samples: true }} className="btn-outline text-[16px] px-5 py-3">Try it with sample files</Link>
            </div>
            <p className="m-0 mt-4 text-[14px] text-dim">Samples: a short annual report and project plan for an apple co-op.</p>
          </div>

          <figure className="flex-[1_1_540px] min-w-0 m-0 card p-5 sm:p-6" aria-label="Example answer from the sample files">
            <p className="m-0 font-mono text-[12px] text-dim">question</p>
            <p className="m-0 mt-1.5 text-[16px]">When will the new cold-storage building open, and what will it cost?</p>
            <p className="m-0 mt-4 text-[16px] leading-[1.7]">
              The building is due to open on <strong className="font-semibold">1 September 2026</strong>.<Cite n={1} /> Its
              approved budget is <strong className="font-semibold">600,000 credits</strong>.<Cite n={2} />
            </p>
            <div className="mt-5 pt-4 border-t border-rule flex justify-between font-mono text-[12px] text-dim">
              <span>5 passages read · 2 cited</span><span>closer match →</span>
            </div>
            <ul className="list-none m-0 mt-2.5 p-0 flex flex-col gap-2 font-mono text-[12px]">
              {TRACE.map((t, i) => (
                <li key={t.label} className={`flex items-center gap-2.5 ${t.cited ? "text-ink" : "text-dim"}`}>
                  <span className={`w-3.5 ${t.cited ? "text-brand" : ""}`}>{t.n ?? "·"}</span>
                  <span className="w-[150px] sm:w-[180px] truncate">{t.label}</span>
                  <span className="flex-1 h-2 rounded-full bg-rule overflow-hidden" aria-hidden="true">
                    <span className={`block h-full rounded-full origin-left animate-bar-grow ${t.cited ? "bg-matched" : t.kept ? "bg-matched-soft" : "bg-unused"}`}
                          style={{ width: `${t.width}%`, animationDelay: `${200 + i * 70}ms` }} />
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2 font-mono text-[12px]">
              <span className="px-2 py-1 rounded-[5px] bg-ok/15 text-[#8FD9AE]">gemini-2.5-flash · answered</span>
              <span className="px-2 py-1 rounded-[5px] border border-line text-dim">3.5-flash-lite · standby</span>
              <span className="px-2 py-1 rounded-[5px] border border-line text-dim">3.1-flash-lite · standby</span>
            </div>
          </figure>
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
                    <span className="flex justify-between gap-2"><span className="truncate">cold_storage_plan.docx</span><span className="text-[#8FD9AE]">ready</span></span>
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
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
            <h2 id="how-title" className="m-0 font-display text-[30px] sm:text-[32px] font-semibold tracking-[-0.02em]">How an answer is made</h2>
            <p className="m-0 mt-3 mb-9 text-[16px] text-muted max-w-[42em]">The same five steps run for every question about your files. Open “How this answer was found” under any answer to see them for that question.</p>
            <ol className="list-none m-0 p-0 flex flex-wrap gap-3">
              {STEPS.map(([name, text], i) => (
                <li key={name} className="flex-[1_1_190px] card p-4">
                  <span className="font-mono text-[12px] text-brand">{i + 1} {name}</span>
                  <p className="m-0 mt-2 text-[15px] leading-normal">{text}</p>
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
