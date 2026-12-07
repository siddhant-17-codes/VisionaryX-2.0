import { useState } from "react";
import { Link } from "react-router-dom";
import Wordmark from "../brand/Wordmark";
import { CloseIcon, GithubIcon, MenuIcon } from "../icons/Icons";

export const REPO_URL = "https://github.com/siddhant-17-codes/VisionaryX-2.0";

export default function Navbar({ onHowClick }) {
  const [open, setOpen] = useState(false);
  const how = () => { setOpen(false); onHowClick?.(); };

  return (
    <header className="border-b border-rule sticky top-0 z-20 bg-ground/90 backdrop-blur">
      <nav aria-label="Main" className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-5">
        <Link to="/" aria-label="VisionaryX home" className="rounded"><Wordmark className="text-[21px]" /></Link>
        <div className="hidden md:flex items-center gap-7 text-[15px]">
          <button type="button" onClick={how} className="bg-transparent border-0 p-0 text-muted hover:text-ink cursor-pointer transition-colors">How it works</button>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-muted hover:text-ink transition-colors">
            <GithubIcon size={15} />GitHub
          </a>
          <Link to="/workspace/pdf" className="btn-primary py-2 text-[15px]">Open workspace</Link>
        </div>
        <button type="button" className="md:hidden w-11 h-11 -mr-2 inline-flex items-center justify-center bg-transparent border-0 text-ink cursor-pointer"
                aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <CloseIcon size={20} /> : <MenuIcon />}
        </button>
      </nav>
      {open && (
        <div className="md:hidden border-t border-rule px-5 py-4 flex flex-col gap-1 animate-fade-up">
          <button type="button" onClick={how} className="text-left bg-transparent border-0 py-2.5 text-[16px] text-ink cursor-pointer">How it works</button>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="py-2.5 text-[16px]">GitHub</a>
          <Link to="/workspace/pdf" className="btn-primary mt-2">Open workspace</Link>
        </div>
      )}
    </header>
  );
}
