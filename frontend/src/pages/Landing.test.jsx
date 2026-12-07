// The landing page claims only what the code does.
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Landing from "./Landing";

vi.mock("../api/health", () => ({ wakeServer: vi.fn(), useServerStatus: () => "ready" }));
vi.mock("../api/status", () => ({
  useServiceStatus: () => ({
    server: "ready", checkedAt: null,
    status: { history: "unreachable", ai: { state: "ok" }, images: { state: "paused", resumes_at: "2099-01-01T00:00:00Z" } },
  }),
}));

const page = () => render(<MemoryRouter><Landing /></MemoryRouter>).container.textContent;

describe("landing page", () => {
  it("describes chunking, search and fallback as they work", () => {
    const text = page();
    expect(text).toContain("1,000-character passages that overlap by 150");
    expect(text).toContain("Matches by meaning and by exact words are merged");
    expect(text).toContain("If every model is out of quota, you still get the best-matching passages, cited.");
    expect(text).not.toMatch(/semantic chunking|production-grade|structured/i);
  });

  it("shows a model chain, not one fixed model", () => {
    page();
    expect(screen.getByText("gemini-2.5-flash · answered")).toBeInTheDocument();
    expect(screen.getByText("3.5-flash-lite · standby")).toBeInTheDocument();
  });

  it("sends both calls to action to Documents", () => {
    page();
    for (const name of ["Open workspace", "Try it with sample files"]) {
      expect(screen.getAllByRole("link", { name })[0]).toHaveAttribute("href", "/workspace/pdf");
    }
  });

  it("reports live service status in the footer", () => {
    page();
    const status = screen.getByRole("region", { name: "Service status" });
    expect(status).toHaveTextContent("Saved historyNot saving right now");
    expect(status).toHaveTextContent(/Image generationBack at/);
  });
});
