// Small helpers shared by the trace and source panels.

/** "plan.docx · Budget", "report.pdf · p. 4", or just the file name. */
export function sourceLabel({ source, page, section }, { short = false } = {}) {
  const name = source ? (short ? shortName(source) : source) : "Document";
  if (section) return `${name} · ${section}`;
  return page > 0 ? `${name} · p. ${page}` : name;
}

/** lumen_ridge_cold_storage_plan.docx -> cold_storage_plan.docx when space is tight. */
export function shortName(name) {
  if (name.length <= 24) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot) : "";
  const parts = name.slice(0, dot > 0 ? dot : undefined).split(/[_-]/);
  let out = "";
  for (let i = parts.length - 1; i >= 0; i--) {
    const next = parts[i] + (out ? "_" + out : "");
    if ((next + ext).length > 22) break;
    out = next;
  }
  return (out || parts[parts.length - 1]) + ext;
}

const STOP = new Set(("about after also been before being both could does each from have here into just more most " +
  "much only other over same some such than that their them then there these they this those very what when where " +
  "which while will with would your").split(" "));

/** Words (4+ letters) and figures (2+ digits, so a lone "1" is not marked) the answer and the passage share, for highlighting. */
export function sharedTerms(answer, passage) {
  const clean = (s) => s.replace(/\[\d+(?:\s*[,;]\s*\d+)*\]/g, " ");
  const terms = new Set();
  for (const m of clean(answer).matchAll(/\d[\d,.]*\d|[A-Za-z][A-Za-z'-]{3,}/g)) {
    const t = m[0].toLowerCase();
    if (!STOP.has(t)) terms.add(t);
  }
  const inPassage = passage.toLowerCase();
  return [...terms].filter((t) => inPassage.includes(t)).sort((a, b) => b.length - a.length).slice(0, 40);
}

/** Split text into [{text, hit}] pieces around the given terms. */
export function splitOnTerms(text, terms) {
  if (!terms.length) return [{ text, hit: false }];
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  return text.split(re).filter(Boolean).map((piece) => ({ text: piece, hit: terms.includes(piece.toLowerCase()) }));
}
