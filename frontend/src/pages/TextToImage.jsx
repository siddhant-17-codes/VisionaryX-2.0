import { useEffect, useState } from "react";
import { getImageStatus } from "../api/image";
import { ErrorNotice } from "../components/feedback/ConversationNotices";
import Notice from "../components/feedback/Notice";
import { DownloadIcon, SparkleIcon } from "../components/icons/Icons";
import { useImageGenerate } from "../hooks/useImage";
import { inSeconds, localTime } from "../utils/time";

export default function TextToImage() {
  const [prompt, setPrompt] = useState("");
  const { imageB64, loading, error, generate } = useImageGenerate();
  const [pausedUntil, setPausedUntil] = useState(null);

  // Say "paused" before anyone types. If this check fails, generating reports it.
  useEffect(() => {
    getImageStatus()
      .then((s) => { if (!s.available && s.resumes_at) setPausedUntil(new Date(s.resumes_at)); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (error?.type === "ImageQuotaExceededError") setPausedUntil(inSeconds(error.retryAfter || 3600));
  }, [error]);

  const paused = pausedUntil && pausedUntil > new Date();
  const submit = (e) => { e.preventDefault(); if (prompt.trim() && !paused && !loading) generate(prompt.trim()); };

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-7 py-7">
      <header className="mb-6">
        <h1 className="m-0 font-display text-[24px] font-semibold tracking-[-0.02em]">Generate</h1>
        <p className="m-0 mt-1 text-[15px] text-muted">Describe a picture and download it as a PNG. Made with FLUX.1 schnell.</p>
      </header>
      <div className="flex flex-wrap gap-6 items-start">
        <form onSubmit={submit} className="flex-[1_1_360px] min-w-0 flex flex-col gap-3">
          {paused && (
            <Notice kind="limit" title={`New images are back at ${localTime(pausedUntil)}`}>
              <span className="sr-only">Image generation is paused. </span>
              Today’s free images for all visitors are used up. You can still write your description; it will be here when you come back.
            </Notice>
          )}
          <label htmlFor="image-prompt" className="sr-only">Describe the image</label>
          <textarea id="image-prompt" rows={4} value={prompt} onChange={(e) => setPrompt(e.target.value)}
                    placeholder="An apple orchard at dawn, watercolour, soft light"
                    className="field px-4 py-3 text-[16px] leading-relaxed resize-none" />
          <button type="submit" className="btn-primary" disabled={loading || paused || !prompt.trim()}>
            {loading ? "Generating…" : paused ? "Paused" : "Generate Image"}
          </button>
          <p className="m-0 text-[13px] text-dim">Usually ready in a few seconds. Up to 20 images a day per visitor.</p>
        </form>

        <section aria-label="Result" className="flex-[1_1_380px] min-w-0">
          {error && !loading && error.type !== "ImageQuotaExceededError" && <ErrorNotice error={error} onRetry={() => generate(prompt.trim())} />}
          <div className="relative aspect-square max-w-[512px] rounded-xl border border-rule bg-panel overflow-hidden flex items-center justify-center">
            {imageB64 ? (
              <img src={`data:image/png;base64,${imageB64}`} alt="generated" className="w-full h-full object-cover animate-fade-up" />
            ) : loading ? (
              <div className="w-3/5" role="status">
                <p className="m-0 mb-3 text-center text-[15px] text-muted">Generating…</p>
                <div className="h-[3px] rounded bg-rule overflow-hidden" aria-hidden="true"><div className="h-full w-2/5 bg-matched animate-sweep" /></div>
              </div>
            ) : (
              <div className="text-center px-6 text-dim">
                <SparkleIcon size={26} className="mx-auto mb-2" />
                <p className="m-0 text-[15px]">Your image will appear here</p>
              </div>
            )}
          </div>
          {imageB64 && (
            <a href={`data:image/png;base64,${imageB64}`} download="visionaryx-image.png" className="btn-outline mt-3 max-w-[512px] w-full">
              <DownloadIcon /> Download PNG
            </a>
          )}
        </section>
      </div>
    </div>
  );
}
