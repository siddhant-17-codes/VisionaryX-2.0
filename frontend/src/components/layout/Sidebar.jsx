import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useServiceStatus } from "../../api/status";
import { useSessionContext } from "../../context/SessionContext";
import Wordmark from "../brand/Wordmark";
import { ChatIcon, ImageIcon, PDFIcon, PlusIcon, SparkleIcon, TrashIcon } from "../icons/Icons";

const tools = [
  { to: "/workspace/pdf",      label: "Documents", Icon: PDFIcon,     mode: "pdf" },
  { to: "/workspace/chat",     label: "Chat",      Icon: ChatIcon,    mode: "chat" },
  { to: "/workspace/image",    label: "Images",    Icon: ImageIcon,   mode: "image" },
  { to: "/workspace/generate", label: "Generate",  Icon: SparkleIcon, mode: "generate" },
];
const routeFor = Object.fromEntries(tools.map((t) => [t.mode, t.to]));
const modeLabel = { pdf: "docs", chat: "chat", image: "image", generate: "image" };

function ServerLine() {
  const { server, status } = useServiceStatus();
  const line = server === "waking" ? ["bg-wait", "Server starting"]
    : server === "offline" ? ["bg-bad", "Server not answering"]
    : status?.history === "unreachable" ? ["bg-wait", "History not saving"]
    : status?.ai?.state === "limited" ? ["bg-wait", "AI answers limited"]
    : server === "ready" ? ["bg-ok", "Server awake"] : ["bg-edge", "Checking server"];
  return (
    <p className="m-0 flex items-center gap-2 font-mono text-[11px] text-muted" role="status">
      <span aria-hidden="true" className={`w-[7px] h-[7px] rounded-full ${line[0]}`} />{line[1]}
    </p>
  );
}

export default function Sidebar({ onClose }) {
  const { sessions, historyError, removeSession } = useSessionContext();
  const navigate = useNavigate();
  const location = useLocation();

  const openSession = (s) => {
    navigate(routeFor[s.mode] || "/workspace/chat", { state: { sessionId: s.id, restore: true } });
    onClose?.();
  };
  const remove = (s) => {
    if (window.confirm(`Delete “${s.title}”? This can’t be undone.`)) removeSession(s.id);
  };
  // In Documents, a new conversation is an empty Documents page (for a new set of files);
  // anywhere else it is a new chat.
  const startNew = () => {
    const docs = location.pathname.startsWith("/workspace/pdf");
    navigate(docs ? "/workspace/pdf" : "/workspace/chat", { state: { fresh: Date.now() } });
    onClose?.();
  };

  return (
    <aside className="w-[236px] h-full bg-side border-r border-rule flex flex-col gap-5 px-3 py-4 flex-shrink-0">
      <Link to="/" onClick={onClose} aria-label="VisionaryX home" className="px-2 py-0.5 self-start rounded"><Wordmark className="text-[19px]" /></Link>

      <button type="button" onClick={startNew} className="btn-outline justify-start py-2 text-[14px] bg-panel">
        <PlusIcon /> New conversation
      </button>

      <nav aria-label="Tools" className="flex flex-col gap-0.5">
        {tools.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} onClick={onClose}
                   className={({ isActive }) => `flex items-center gap-2.5 px-2.5 py-2 rounded text-[15px] transition-colors duration-150
                     ${isActive ? "bg-raised text-ink font-medium" : "text-muted hover:text-ink hover:bg-panel"}`}>
            {({ isActive }) => <><Icon className={isActive ? "text-brand" : ""} />{label}</>}
          </NavLink>
        ))}
      </nav>

      <div className="flex-1 min-h-0 flex flex-col">
        <h2 className="m-0 px-2.5 pb-1.5 text-[12px] font-normal text-dim">Recent</h2>
        {historyError && <p className="m-0 px-2.5 text-[13px] leading-relaxed text-muted">History can’t be loaded right now. It will come back by itself.</p>}
        {!historyError && sessions.length === 0 && <p className="m-0 px-2.5 text-[13px] text-dim">Your conversations will appear here.</p>}
        <ul className="list-none m-0 p-0 overflow-y-auto flex flex-col gap-0.5">
          {sessions.slice(0, 15).map((s) => (
            <li key={s.id} className="group flex items-center gap-1 rounded hover:bg-panel transition-colors">
              <button type="button" onClick={() => openSession(s)}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 bg-transparent border-0 px-2.5 py-1.5 text-left cursor-pointer text-[14px] text-muted hover:text-ink">
                <span className="truncate">{s.title}</span>
                <span className="font-mono text-[11px] text-dim flex-shrink-0" aria-hidden="true">{modeLabel[s.mode]}</span>
              </button>
              <button type="button" onClick={() => remove(s)} aria-label={`Delete conversation: ${s.title}`}
                      className="md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 transition-opacity bg-transparent border-0
                                 p-1.5 mr-1 rounded text-dim hover:text-bad cursor-pointer">
                <TrashIcon size={13} />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-3 border-t border-rule px-2 flex flex-col gap-1.5">
        <ServerLine />
        <p className="m-0 text-[12px] leading-relaxed text-dim">Your history is saved in this browser only. No account needed.</p>
      </div>
    </aside>
  );
}
