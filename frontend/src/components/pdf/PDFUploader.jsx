import { useRef, useState } from "react";
import { UploadIcon } from "../icons/Icons";

const ACCEPT = ".pdf,.docx";

/** Empty state of Documents: add files, or open the samples in one click. While
 *  indexing, each file is listed with its progress so nothing feels stuck. */
export default function PDFUploader({ onUpload, onSamples, loading, pendingFiles = [] }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const open = () => { if (!loading) input.current.click(); };

  const take = (files) => {
    const list = Array.from(files || []);
    if (list.length && !loading) onUpload(list);
  };

  if (loading) {
    return (
      <div className="card p-6" role="status" aria-live="polite" aria-busy="true">
        <p className="m-0 text-[16px] font-medium">Reading your files</p>
        <p className="m-0 mt-1 text-[14px] text-muted">Each file is split into passages and indexed. Large files take up to a minute.</p>
        <div className="h-[3px] rounded bg-rule overflow-hidden mt-4" aria-hidden="true">
          <div className="h-full w-2/5 rounded bg-matched animate-sweep" />
        </div>
        {pendingFiles.length > 0 && (
          <ul className="list-none m-0 mt-4 p-0 flex flex-col gap-2 font-mono text-[13px]">
            {pendingFiles.map((name) => (
              <li key={name} className="flex justify-between gap-4"><span className="truncate">{name}</span><span className="text-wait flex-shrink-0">reading…</span></li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="button"
        tabIndex={0}
        aria-label="Add PDF or Word files"
        onClick={open}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed px-6 py-12 text-center cursor-pointer transition-colors duration-150
                    flex flex-col items-center gap-3 ${dragging ? "border-brand bg-brand/5" : "border-line hover:border-edge focus-visible:border-brand"}`}
      >
        <input ref={input} type="file" accept={ACCEPT} multiple className="hidden"
               onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
        <UploadIcon size={28} className="text-muted" />
        <div>
          <p className="m-0 text-[16px] font-medium">{dragging ? "Drop to add these files" : "Add PDF or Word files"}</p>
          <p className="m-0 mt-1 text-[14px] text-muted">Drag them here or click to choose · up to 5 files, 10 MB each</p>
        </div>
      </div>
      {onSamples && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[14px] text-muted">
          <span>No files to hand?</span>
          <button type="button" className="btn-quiet text-brand text-[14px] px-0" onClick={onSamples}>Try it with sample files</button>
          <span className="text-dim">(an apple co-op’s annual report and project plan)</span>
        </div>
      )}
    </div>
  );
}
