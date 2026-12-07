// Reset times from the backend are UTC; visitors read them in their own time.

/** "1:30 PM today", "5:30 AM tomorrow", or "Tue 9:00 AM" further out. */
export function localTime(input, now = new Date()) {
  const when = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(when.getTime())) return "";
  const time = when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(when) - startOf(now)) / 86400000);
  if (days === 0) return `${time} today`;
  if (days === 1) return `${time} tomorrow`;
  return `${when.toLocaleDateString([], { weekday: "short" })} ${time}`;
}

/** A Date `seconds` from now, for Retry-After values. */
export const inSeconds = (seconds, now = Date.now()) => new Date(now + seconds * 1000);
