import { AlertIcon, CheckIcon, ClockIcon, HourglassIcon } from "../icons/Icons";

// One look for every state the free hosting can cause (see the "When things go wrong"
// board). Colour is kept for the icon; the text stays calm.
//   wait:  it will sort itself out (server starting, busy for a moment, offline)
//   limit: back at a known time (daily quota, image allowance)
//   bad:   one action from the visitor fixes it
//   ok:    it worked
export const KINDS = {
  wait:  { Icon: ClockIcon,     color: "#E5B454", tint: "rgba(229,180,84,.14)" },
  limit: { Icon: HourglassIcon, color: "#E5B454", tint: "rgba(229,180,84,.14)" },
  bad:   { Icon: AlertIcon,     color: "#F06A5F", tint: "rgba(240,106,95,.14)" },
  ok:    { Icon: CheckIcon,     color: "#5FC28A", tint: "rgba(95,194,138,.14)" },
};

export function SignalIcon({ kind = "wait", size = 28 }) {
  const { Icon, color, tint } = KINDS[kind] || KINDS.wait;
  return (
    <span aria-hidden="true" className="inline-flex items-center justify-center flex-shrink-0"
          style={{ width: size, height: size, borderRadius: size >= 24 ? 8 : 6, background: tint }}>
      <Icon size={size >= 24 ? 16 : 13} color={color} />
    </span>
  );
}

/** A notice in the flow of the page. `progress` adds the thin "working on it" bar. */
export default function Notice({ kind = "wait", title, children, actions, onDismiss, progress = false,
                                 compact = false, live = "polite", className = "" }) {
  return (
    <div role="status" aria-live={live}
         className={`card animate-fade-up ${compact ? "px-4 py-3" : "p-4"} ${className}`}>
      {progress && (
        <div className="h-[3px] rounded bg-rule overflow-hidden mb-3.5" aria-hidden="true">
          <div className="h-full w-2/5 rounded bg-wait animate-sweep" />
        </div>
      )}
      <div className={`flex gap-3 ${compact ? "items-center" : "items-start"}`}>
        <SignalIcon kind={kind} size={compact ? 22 : 28} />
        <div className="flex-1 min-w-0">
          {title && <p className="text-[15px] font-medium text-ink">{title}</p>}
          {children && <div className={`text-[14px] leading-relaxed text-muted ${title ? "mt-1" : ""}`}>{children}</div>}
          {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
        </div>
        {onDismiss && (
          <button onClick={onDismiss} aria-label="Dismiss" className="btn-quiet w-8 h-8 justify-center">✕</button>
        )}
      </div>
    </div>
  );
}
