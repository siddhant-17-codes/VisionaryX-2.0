import { Link } from "react-router-dom";
import { useServiceStatus } from "../../api/status";
import { localTime } from "../../utils/time";
import Wordmark from "../brand/Wordmark";
import { REPO_URL } from "./Navbar";

const VERSION = "2.1.0";

function statusRows(server, status) {
  if (server === "waking") return [["wait", "Server", "Starting up"]];
  if (server === "offline") return [["bad", "Server", "Not answering"]];
  if (server !== "ready" || !status) return [["idle", "Server", "Checking…"]];
  return [
    ["ok", "Server", "Awake"],
    status.history === "ok" ? ["ok", "Saved history", "Working"] : ["wait", "Saved history", "Not saving right now"],
    status.ai.state === "ok" ? ["ok", "AI answers", "Working"] : ["wait", "AI answers", "Daily limit reached"],
    status.images.state === "ok" ? ["ok", "Image generation", "Available"]
      : ["wait", "Image generation", `Back at ${localTime(status.images.resumes_at)}`],
  ];
}

const DOT = { ok: "bg-ok", wait: "bg-wait", bad: "bg-bad", idle: "bg-edge" };

export default function Footer() {
  const { server, status, checkedAt } = useServiceStatus();
  return (
    <footer className="border-t border-rule bg-foot">
      <div className="max-w-[1200px] mx-auto px-5 sm:px-8 pt-12 pb-7 flex flex-wrap gap-x-14 gap-y-10">
        <div className="flex-[1_1_260px] min-w-0">
          <Link to="/" aria-label="VisionaryX home" className="rounded"><Wordmark className="text-[19px]" /></Link>
          <p className="m-0 mt-3.5 text-[15px] leading-relaxed text-muted max-w-[22em]">
            Ask your documents and see how every answer was found. Open source under the MIT licence.
          </p>
        </div>
        <nav aria-label="Tools" className="flex-[0_1_150px]">
          <h2 className="m-0 mb-3 text-[14px] font-normal text-dim">Tools</h2>
          <ul className="list-none m-0 p-0 flex flex-col gap-2.5 text-[15px]">
            <li><Link to="/workspace/pdf" className="hover:text-brand transition-colors">Documents</Link></li>
            <li><Link to="/workspace/chat" className="hover:text-brand transition-colors">Chat</Link></li>
            <li><Link to="/workspace/image" className="hover:text-brand transition-colors">Images</Link></li>
            <li><Link to="/workspace/generate" className="hover:text-brand transition-colors">Generate</Link></li>
          </ul>
        </nav>
        <nav aria-label="Project" className="flex-[0_1_180px]">
          <h2 className="m-0 mb-3 text-[14px] font-normal text-dim">Project</h2>
          <ul className="list-none m-0 p-0 flex flex-col gap-2.5 text-[15px]">
            <li><a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-brand transition-colors">Source code</a></li>
            <li><a href={`${REPO_URL}/blob/main/docs/ARCHITECTURE.md`} target="_blank" rel="noreferrer" className="hover:text-brand transition-colors">Architecture notes</a></li>
            <li><a href={`${REPO_URL}/tree/main/docs/releases`} target="_blank" rel="noreferrer" className="hover:text-brand transition-colors">Release notes</a></li>
            <li><a href={`${REPO_URL}/issues/new`} target="_blank" rel="noreferrer" className="hover:text-brand transition-colors">Report a problem</a></li>
          </ul>
        </nav>
        <section aria-label="Service status" className="flex-[1_1_260px] min-w-[240px]">
          <h2 className="m-0 mb-3 text-[14px] font-normal text-dim">
            Service status{checkedAt ? ` · checked ${checkedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}
          </h2>
          <ul className="list-none m-0 p-0 flex flex-col gap-2.5 text-[15px]" aria-live="polite">
            {statusRows(server, status).map(([kind, label, value]) => (
              <li key={label} className="flex items-center gap-2.5">
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${DOT[kind]}`} />
                <span className="flex-1">{label}</span><span className="text-muted">{value}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-5 border-t border-rule flex flex-wrap justify-between gap-x-6 gap-y-2 text-[13px] text-dim">
        <span>© {new Date().getFullYear()} VisionaryX · v{VERSION}</span>
        <span>Runs on free hosting: the server sleeps after 15 minutes without visitors.</span>
      </div>
    </footer>
  );
}
