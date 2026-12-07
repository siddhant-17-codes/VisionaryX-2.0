import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { wakeServer } from "../../api/health";
import Wordmark from "../brand/Wordmark";
import { MenuIcon } from "../icons/Icons";
import ServerStatusBanner from "./ServerStatusBanner";
import Sidebar from "./Sidebar";

export default function Layout({ children, showSidebar = true }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => { wakeServer(); }, []);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!showSidebar) return <>{children}</>;

  return (
    // Exactly the visible height (dvh leaves out mobile browser bars). Only the content
    // area scrolls, so the bars stay put.
    <div className="flex h-screen h-dvh overflow-hidden bg-ground">
      {open && <div className="fixed inset-0 bg-black/55 z-20 md:hidden animate-fade-up" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className={`fixed md:static inset-y-0 left-0 z-30 transition-transform duration-200 ease-out
                       ${open ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}>
        <Sidebar onClose={() => setOpen(false)} />
      </div>

      <main className="flex-1 min-w-0 flex flex-col">
        <div className="md:hidden flex items-center gap-1 h-14 px-2 border-b border-rule flex-shrink-0">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}
                  className="w-11 h-11 inline-flex items-center justify-center bg-transparent border-0 text-ink cursor-pointer rounded">
            <MenuIcon />
          </button>
          <Link to="/" aria-label="VisionaryX home" className="rounded"><Wordmark className="text-[17px]" /></Link>
        </div>
        <ServerStatusBanner />
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
