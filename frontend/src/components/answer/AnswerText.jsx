import ReactMarkdown from "react-markdown";

// Turns the model's [2] and [1, 3] markers into links the renderer below makes into
// citation buttons. Only for document answers: in general chat "[1]" is just text.
const MARKER = /\[(\d+(?:\s*[,;]\s*\d+)*)\]/g;
export const linkCitations = (text) =>
  text.replace(MARKER, (_, group) =>
    group.split(/[,;]/).map((n) => `[${n.trim()}](#cite-${n.trim()})`).join(""));

const prose = {
  p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  h1: ({ children }) => <h3 className="font-display text-[19px] font-semibold mt-4 mb-2">{children}</h3>,
  h2: ({ children }) => <h3 className="font-display text-[17px] font-semibold mt-4 mb-2">{children}</h3>,
  h3: ({ children }) => <h4 className="text-[16px] font-semibold mt-3 mb-1.5">{children}</h4>,
  ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1 marker:text-dim">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1 marker:text-dim">{children}</ol>,
  li: ({ children }) => <li className="pl-1">{children}</li>,
  // react-markdown 9 has no `inline` flag: style code inline; `pre` restyles the code inside it.
  code: ({ className, children }) => (
    <code className={`font-mono text-[0.88em] bg-raised text-ink rounded px-1.5 py-0.5 ${className || ""}`}>{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="bg-panel border border-rule rounded-lg p-3.5 my-3 overflow-x-auto text-[13px] leading-relaxed
                    [&>code]:bg-transparent [&>code]:p-0">{children}</pre>
  ),
  blockquote: ({ children }) => <blockquote className="border-l-2 border-edge pl-4 my-3 text-muted">{children}</blockquote>,
  hr: () => <hr className="border-rule my-4" />,
};

export default function AnswerText({ text, numbers = null, active = null, onCite, className = "" }) {
  const citeable = numbers && numbers.size > 0;
  const components = {
    ...prose,
    a: ({ href = "", children }) => {
      if (href.startsWith("#cite-")) {
        const n = Number(href.slice(6));
        if (!citeable || !numbers.has(n)) return <span className="text-dim">[{n}]</span>;
        return (
          <button type="button" className={`cite ${active === n ? "cite-active" : ""}`}
                  aria-label={`Show source ${n}`} aria-pressed={active === n} onClick={() => onCite?.(n)}>
            {n}
          </button>
        );
      }
      return <a href={href} target="_blank" rel="noreferrer" className="text-ink underline underline-offset-[3px] decoration-edge hover:decoration-ink">{children}</a>;
    },
  };
  return (
    <div className={`text-[16.5px] leading-[1.7] text-ink ${className}`}>
      <ReactMarkdown components={components}>{citeable ? linkCitations(text) : text}</ReactMarkdown>
    </div>
  );
}
