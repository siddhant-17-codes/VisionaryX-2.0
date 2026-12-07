import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import DocAnswer from "../components/answer/DocAnswer";
import SourcePanel from "../components/answer/SourcePanel";
import ChatInput from "../components/chat/ChatInput";
import { ErrorNotice, NotSavingNotice, WakingNotice } from "../components/feedback/ConversationNotices";
import Notice from "../components/feedback/Notice";
import { ChevronIcon, CloseIcon } from "../components/icons/Icons";
import PDFUploader from "../components/pdf/PDFUploader";
import { usePDF } from "../hooks/usePDF";

const MAX_FILES = 5;  // same limit as the server

const wide = () => typeof window !== "undefined" && window.matchMedia?.("(min-width: 1024px)").matches;

export default function PDFChat() {
  const location = useLocation();
  const navigate = useNavigate();
  // "Try it with sample files" on the landing page opens the samples in a new conversation.
  const wantsSamples = Boolean(location.state?.samples);
  const freshStart = location.state?.fresh || null;  // "New conversation" in the sidebar
  const doc = usePDF(location.state?.sessionId || null, { fresh: wantsSamples || Boolean(freshStart) });
  const { messages, indexed, files, error, phase, loading } = doc;
  const [active, setActive] = useState(null);      // { index, number } of the source shown
  const [sheetOpen, setSheetOpen] = useState(false);
  const listRef = useRef(null);
  const fileInput = useRef(null);

  // Only once: the browser keeps this state through a reload, which would otherwise
  // open the samples again in another empty conversation.
  useEffect(() => {
    if (!wantsSamples) return;
    navigate(location.pathname, { replace: true, state: null });
    doc.addSamples();
  }, [wantsSamples]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!freshStart) return;
    doc.reset();
    setActive(null);
    navigate(location.pathname, { replace: true, state: null });
  }, [freshStart]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the answer as it streams, without scrolling the whole page.
  useEffect(() => {
    const list = listRef.current;
    list?.scrollTo?.({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, phase, error]);

  // When an answer finishes on a wide screen, open its first cited source beside it.
  const last = messages.at(-1);
  useEffect(() => {
    if (last?.role !== "assistant" || last.streaming || !last.citations?.length || !wide()) return;
    const first = last.citations.find((c) => c.cited);
    if (first) setActive({ index: messages.length - 1, number: first.number });
  }, [last, messages.length]);

  const cite = (index) => (number) => {
    setActive({ index, number });
    if (!wide()) setSheetOpen(true);
  };
  const shown = active && messages[active.index];
  const fileFor = useMemo(() => (name) => doc.fileObjects.find((f) => f.name === name), [doc.fileObjects]);

  const [filesOpen, setFilesOpen] = useState(false);  // phones: the file list opens from "3 files"
  const removable = files.length > 0 && !doc.uploading && !loading;
  const remove = (name) => {
    const question = files.length === 1
      ? `Remove “${name}”? Answers so far stay, and you can add other files to this conversation.`
      : `Remove “${name}” from this conversation? Answers so far stay; new questions won’t use it.`;
    if (window.confirm(question)) {
      doc.removeFile(name);
    }
  };
  const tag = (f) => (
    <span key={f} className="file-tag max-w-[280px] gap-1 pr-1" title={f}>
      <span className="truncate">{f}</span>
      {removable && (
        <button type="button" onClick={() => remove(f)} aria-label={`Remove ${f}`}
                className="flex-shrink-0 w-6 h-6 sm:w-5 sm:h-5 inline-flex items-center justify-center rounded-sm text-dim hover:text-ink hover:bg-raised border-0 bg-transparent cursor-pointer">
          <CloseIcon size={12} />
        </button>
      )}
    </span>
  );
  const fileTags = <>
    <span className="hidden sm:contents">{files.map(tag)}</span>
    {files.length > 0 && (
      <button type="button" className="sm:hidden btn-quiet px-0 text-[14px]" aria-expanded={filesOpen}
              onClick={() => setFilesOpen(!filesOpen)}>
        {files.length} file{files.length > 1 ? "s" : ""} <ChevronIcon className={filesOpen ? "rotate-180" : ""} />
      </button>
    )}
  </>;

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 sm:px-7 py-3 sm:py-3.5 border-b border-rule flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 flex-shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="m-0 font-display text-[18px] font-semibold">Documents</h1>
          {fileTags}
        </div>
        {filesOpen && files.length > 0 && (
          <div className="sm:hidden basis-full flex flex-wrap gap-2">{files.map(tag)}</div>
        )}
        {indexed && (
          <div className="flex items-center gap-3">
            <span className="text-[13px] text-dim whitespace-nowrap" aria-live="polite">{files.length} of {MAX_FILES} files</span>
            <input ref={fileInput} type="file" accept=".pdf,.docx" multiple className="hidden"
                   onChange={(e) => { const l = Array.from(e.target.files); e.target.value = ""; if (l.length) doc.addFiles(l, { add: true }); }} />
            <button type="button" className="btn-outline py-1.5 text-[14px]" onClick={() => fileInput.current.click()}
                    disabled={doc.uploading || files.length >= MAX_FILES}
                    title={files.length >= MAX_FILES ? `A conversation holds up to ${MAX_FILES} files. Start a new conversation for more.` : `Add more files to this conversation (up to ${MAX_FILES} in all)`}>
              {doc.uploading ? "Working…" : "Add files"}
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 min-h-0 flex">
        <section ref={listRef} aria-label="Conversation" className="flex-1 min-w-0 overflow-y-auto">
          <div className="max-w-[880px] mx-auto px-4 sm:px-7 py-7 flex flex-col gap-6">
            {doc.notSaving && <NotSavingNotice onDismiss={doc.dismissNotSaving} />}
            {doc.report && (doc.report.skipped.length > 0 || !doc.report.saved) && <UploadReport report={doc.report} files={files} onDismiss={doc.dismissReport} />}

            {messages.map((m, i) => m.role === "user" ? (
              <div key={i} className="self-end max-w-[560px] bg-raised rounded-lg px-4 py-2.5 text-[16px] leading-relaxed whitespace-pre-wrap animate-fade-up">{m.content}</div>
            ) : (
              <DocAnswer key={i} message={m} phase={phase} active={active?.index === i ? active.number : null} onCite={cite(i)} />
            ))}

            {phase === "waking" && <WakingNotice onCancel={doc.cancel} />}
            {(phase === "finding") && last?.role === "user" && <p className="m-0 text-[15px] text-muted" role="status">Finding the passages…</p>}
            {error && !loading && (
              <ErrorNotice error={error} retryIn={doc.retryIn} onRetry={doc.retry} onCancelRetry={doc.cancel}
                           onReupload={doc.askForFilesAgain} />
            )}

            {!indexed && (
              <div className="max-w-[600px] w-full mx-auto mt-[6vh]">
                {messages.length === 0 && (
                  <div className="text-center mb-7">
                    <h2 className="m-0 font-display text-[28px] font-semibold tracking-[-0.02em]">Ask your documents</h2>
                    <p className="m-0 mt-2 text-[16px] text-muted">Every answer is numbered back to the page or section it came from.</p>
                  </div>
                )}
                <PDFUploader onUpload={(l) => doc.addFiles(l, { keepMessages: messages.length > 0 })}
                             onSamples={messages.length ? null : doc.addSamples}
                             loading={doc.uploading} pendingFiles={doc.pendingFiles} />
              </div>
            )}
          </div>
        </section>

        {shown && (
          <div className="hidden lg:flex w-[360px] xl:w-[400px] flex-shrink-0">
            <SourcePanel citations={shown.citations || []} active={active.number} answer={shown.content}
                         onChange={(n) => setActive({ ...active, number: n })} fileFor={fileFor} />
          </div>
        )}
      </div>

      {sheetOpen && shown && (
        <SourcePanel sheet citations={shown.citations || []} active={active.number} answer={shown.content}
                     onChange={(n) => setActive({ ...active, number: n })} onClose={() => setSheetOpen(false)} fileFor={fileFor} />
      )}

      {indexed && (
        <ChatInput onSend={(q) => doc.ask(q)} loading={loading} placeholder="Ask about these files"
                   label="Question about your files" suggestions={messages.length ? [] : doc.suggested} />
      )}
    </div>
  );
}

function UploadReport({ report, files, onDismiss }) {
  const { skipped, saved } = report;
  return (
    <Notice kind={skipped.length ? "bad" : "wait"} onDismiss={onDismiss}
            title={skipped.length ? `${files.length} of ${files.length + skipped.length} files are ready to ask about` : "Ready, but not saved yet"}>
      {skipped.length > 0 && (
        <ul className="list-none m-0 p-0 flex flex-col gap-2">
          {skipped.map((s) => (
            <li key={s.filename}><span className="font-mono text-[13px] text-ink">{s.filename}</span>: {s.reason}</li>
          ))}
        </ul>
      )}
      {!saved && <p className="m-0 mt-2">The database is unavailable, so these files are kept on the server only until it restarts.</p>}
    </Notice>
  );
}
