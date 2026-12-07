import { useEffect, useId, useRef, useState } from "react";
import { SendIcon } from "../icons/Icons";

/** The question box, shared by Chat and Documents. Enter sends, Shift+Enter adds a line.
 *  `suggestions` show as chips above it until the first question is asked. */
export default function ChatInput({ onSend, loading, placeholder = "Ask VisionaryX anything…",
                                    label = "Your message", suggestions = [], hint = true }) {
  const [value, setValue] = useState("");
  const textareaRef = useRef(null);
  const id = useId();

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 180) + "px";
  }, [value]);

  const send = (text) => {
    if (!text.trim() || loading) return;
    onSend(text.trim());
    setValue("");
  };

  return (
    <div className="px-4 sm:px-7 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-rule flex-shrink-0 bg-ground">
      <div className="max-w-[880px] mx-auto">
        {suggestions.length > 0 && (
          <div className="flex gap-2 mb-2.5 overflow-x-auto pb-0.5" aria-label="Suggested questions">
            {suggestions.map((q) => (
              <button key={q} type="button" className="chip flex-shrink-0" disabled={loading} onClick={() => send(q)}>{q}</button>
            ))}
          </div>
        )}
        <label htmlFor={id} className="sr-only">{label}</label>
        <div className="field flex items-end gap-2.5 pl-4 pr-2 py-2">
          <textarea
            id={id}
            ref={textareaRef}
            rows={1}
            value={value}
            placeholder={placeholder}
            disabled={loading}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(value); } }}
            className="flex-1 bg-transparent border-0 outline-none resize-none text-[16px] leading-[1.5] text-ink
                       placeholder:text-dim py-1.5 max-h-[180px] disabled:opacity-60"
          />
          <button type="button" onClick={() => send(value)} disabled={loading || !value.trim()}
                  aria-label="Send message" className="btn-primary px-3.5 py-2 text-[15px]">
            <span className="hidden sm:inline">Ask</span><SendIcon size={15} />
          </button>
        </div>
        {hint && <p className="m-0 mt-1.5 text-[12px] text-dim hidden sm:block">Enter to send · Shift + Enter for a new line</p>}
      </div>
    </div>
  );
}
