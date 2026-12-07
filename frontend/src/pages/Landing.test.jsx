// The landing page claims only what the code does.
import { fireEvent, render, screen } from "@testing-library/react";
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

  it("shows an answer next to the sample passage it cites", () => {
    page();
    const figure = screen.getByRole("figure", { name: "An answer and the page it cites" });
    expect(figure).toHaveTextContent("lumen_ridge_cold_storage_plan.docx");
    // The figure quotes the sample file word for word.
    expect(figure).toHaveTextContent(
      "The approved budget is 600,000 credits: 410,000 for the building, 150,000 for the cooling system and 40,000 contingency.",
    );
    expect(figure).toHaveTextContent("It is due to open on 1 September 2026");
  });

  it("walks the sample question through the steps", () => {
    page();
    const answer = screen.getByRole("tab", { name: /Answer/ });
    expect(answer).toHaveAttribute("aria-selected", "false");
    fireEvent.click(answer);
    expect(answer).toHaveAttribute("aria-selected", "true");
    expect(document.body.textContent).toContain("The answer cites 3 of the 4 passages it read.");
    fireEvent.click(screen.getByRole("tab", { name: /Fall back/ }));
    expect(document.body.textContent).toContain("The free daily AI limit is used up.");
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
