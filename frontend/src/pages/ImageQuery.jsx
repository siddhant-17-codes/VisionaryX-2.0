import { useEffect, useState } from "react";
import AnswerText from "../components/answer/AnswerText";
import { ErrorNotice } from "../components/feedback/ConversationNotices";
import ImageUploader from "../components/image/ImageUploader";
import { useImageQuery } from "../hooks/useImage";

export default function ImageQuery() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [prompt, setPrompt] = useState("");
  const { answer, model, loading, error, analyse, reset } = useImageQuery();

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (f) => { setFile(f); setPreview(URL.createObjectURL(f)); reset(); };
  const submit = (e) => { e.preventDefault(); if (file && !loading) analyse(file, prompt.trim()); };

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-7 py-7">
      <header className="mb-6">
        <h1 className="m-0 font-display text-[24px] font-semibold tracking-[-0.02em]">Images</h1>
        <p className="m-0 mt-1 text-[15px] text-muted">Ask about a photo, chart or screenshot. Leave the question empty for a full description.</p>
      </header>
      <div className="flex flex-wrap gap-6 items-start">
        <form onSubmit={submit} className="flex-[1_1_380px] min-w-0 flex flex-col gap-3">
          <ImageUploader onSelect={choose} preview={preview} fileName={file?.name} />
          <label htmlFor="image-question" className="sr-only">Question about the image</label>
          <input id="image-question" value={prompt} onChange={(e) => setPrompt(e.target.value)}
                 placeholder="Which month had the biggest harvest? (optional)"
                 className="field px-4 py-3 text-[16px]" />
          <button type="submit" className="btn-primary" disabled={!file || loading}>
            {loading ? "Looking at the image…" : "Ask about this image"}
          </button>
        </form>
        <section aria-label="Answer" className="flex-[1_1_380px] min-w-0">
          {error && !loading && <ErrorNotice error={error} onRetry={() => analyse(file, prompt.trim())} />}
          {loading && (
            <div className="card p-5" role="status">
              <p className="m-0 text-[15px] text-muted">Looking at the image…</p>
              <div className="h-[3px] rounded bg-rule overflow-hidden mt-3" aria-hidden="true"><div className="h-full w-2/5 bg-matched animate-sweep" /></div>
            </div>
          )}
          {answer && !loading && (
            <article className="card p-5 animate-fade-up">
              <AnswerText text={answer} />
              {model && <p className="m-0 mt-3 font-mono text-[12px] text-dim">Answered by {model}</p>}
            </article>
          )}
          {!answer && !loading && !error && (
            <div className="rounded-xl border border-rule p-5 text-[15px] text-dim">The answer will appear here.</div>
          )}
        </section>
      </div>
    </div>
  );
}
