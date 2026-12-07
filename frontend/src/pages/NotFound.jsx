import { Link } from "react-router-dom";
import Wordmark from "../components/brand/Wordmark";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center text-center px-6 gap-5">
      <Link to="/" aria-label="VisionaryX home" className="rounded"><Wordmark className="text-[22px]" /></Link>
      <p className="m-0 font-mono text-[13px] text-dim">404</p>
      <h1 className="m-0 font-display text-[30px] font-semibold tracking-[-0.02em]">There’s no page here</h1>
      <p className="m-0 text-[16px] text-muted max-w-[30em]">The link may be old or mistyped. Your files and conversations are still in the workspace.</p>
      <div className="flex flex-wrap justify-center gap-3 mt-2">
        <Link to="/workspace/pdf" className="btn-primary">Open workspace</Link>
        <Link to="/" className="btn-outline">Home</Link>
      </div>
    </main>
  );
}
