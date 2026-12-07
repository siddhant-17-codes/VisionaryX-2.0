import { useRef, useState } from "react";
import { ImageIcon } from "../icons/Icons";

export default function ImageUploader({ onSelect, preview, fileName }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const open = () => input.current.click();
  const take = (file) => { if (file && file.type.startsWith("image/")) onSelect(file); };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={preview ? "Choose a different image" : "Add an image"}
      onClick={open}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } }}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files[0]); }}
      className={`rounded-xl border-2 border-dashed overflow-hidden cursor-pointer transition-colors duration-150
                  ${dragging ? "border-brand bg-brand/5" : preview ? "border-line hover:border-edge" : "border-line hover:border-edge"}`}
    >
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
             onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; take(f); }} />
      {preview ? (
        <figure className="m-0">
          <img src={preview} alt="The image you chose" className="w-full max-h-[340px] object-contain bg-ground" />
          <figcaption className="flex justify-between gap-3 px-3.5 py-2.5 border-t border-rule text-[13px]">
            <span className="font-mono text-muted truncate">{fileName}</span>
            <span className="text-brand flex-shrink-0">Change image</span>
          </figcaption>
        </figure>
      ) : (
        <div className="px-6 py-12 flex flex-col items-center gap-3 text-center">
          <ImageIcon size={28} className="text-muted" />
          <p className="m-0 text-[16px] font-medium">{dragging ? "Drop to add this image" : "Add a photo, chart or screenshot"}</p>
          <p className="m-0 text-[14px] text-muted">Drag it here or click to choose · PNG, JPEG, WebP or GIF, up to 8 MB</p>
        </div>
      )}
    </div>
  );
}
