import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AnswerText, { linkCitations } from "./AnswerText";
import DocAnswer from "./DocAnswer";
import SourcePanel from "./SourcePanel";
import TracePanel from "./TracePanel";
import { sharedTerms, shortName, sourceLabel, splitOnTerms } from "./sources";

const citations = [
  { number: 1, source: "plan.docx", page: 0, section: "Schedule", chunk: "The building is due to open on 1 September 2026.", cited: true, match: "both", strength: 1 },
  { number: 2, source: "plan.docx", page: 0, section: "Budget", chunk: "The approved budget is 600,000 credits.", cited: true, match: "words", strength: 0.8 },
  { number: 3, source: "report.pdf", page: 4, section: null, chunk: "Revenue was 3.4 million credits.", cited: false, match: "meaning", strength: 0.5 },
];
const retrieval = {
  mode: "hybrid",
  passages: [
    { source: "plan.docx", page: 0, section: "Schedule", number: 1, match: "both", strength: 1, kept: true },
    { source: "plan.docx", page: 0, section: "Budget", number: 2, match: "words", strength: 0.8, kept: true },
    { source: "report.pdf", page: 4, section: null, number: 3, match: "meaning", strength: 0.5, kept: true },
    { source: "report.pdf", page: 2, section: null, number: null, match: "meaning", strength: 0.2, kept: false },
  ],
};

describe("citation markers", () => {
  it("become links for single and grouped numbers", () => {
    expect(linkCitations("Open in May [1]. Cost [2, 3].")).toBe("Open in May [1](#cite-1). Cost [2](#cite-2)[3](#cite-3).");
  });

  it("render as buttons only for numbers that were cited", async () => {
    const onCite = vi.fn();
    render(<AnswerText text="Opens in September [1]. Unknown [7]." numbers={new Set([1])} onCite={onCite} />);
    await userEvent.click(screen.getByRole("button", { name: "Show source 1" }));
    expect(onCite).toHaveBeenCalledWith(1);
    expect(screen.queryByRole("button", { name: "Show source 7" })).toBeNull();
    expect(screen.getByText("[7]")).toBeInTheDocument();
  });

  it("are left alone in general chat", () => {
    render(<AnswerText text="See [1] in the paper." />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("source helpers", () => {
  it("label a source by section, page or file", () => {
    expect(sourceLabel({ source: "a.docx", page: 0, section: "Budget" })).toBe("a.docx · Budget");
    expect(sourceLabel({ source: "b.pdf", page: 4 })).toBe("b.pdf · p. 4");
    expect(sourceLabel({ source: "c.docx", page: 0 })).toBe("c.docx");
  });

  it("shorten long file names from the start", () => {
    expect(shortName("lumen_ridge_cold_storage_plan.docx")).toBe("cold_storage_plan.docx");
    expect(shortName("short.pdf")).toBe("short.pdf");
  });

  it("find the words and figures an answer shares with a passage, ignoring lone digits and markers", () => {
    const terms = sharedTerms("It opens on 1 September 2026 [1] and costs 600,000 credits.", "Due to open on 1 September 2026; budget 600,000 credits.");
    expect(terms).toEqual(expect.arrayContaining(["september", "2026", "600,000", "credits"]));
    expect(terms).not.toContain("1");
    expect(splitOnTerms("Budget 600,000 credits", ["600,000"]).map((p) => p.hit)).toEqual([false, true, false]);
  });
});

describe("TracePanel", () => {
  it("starts closed with a summary, and opens to list every passage read", async () => {
    render(<TracePanel retrieval={retrieval} citations={citations} model="gemini-2.5-flash" />);
    const toggle = screen.getByRole("button", { name: /How this answer was found/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("4 read · 2 cited · gemini-2.5-flash");
    await userEvent.click(toggle);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("gemini-2.5-flash · answered")).toBeInTheDocument();
  });

  it("says when only keyword search was possible", async () => {
    render(<TracePanel retrieval={{ ...retrieval, mode: "keywords" }} citations={citations} defaultOpen />);
    expect(screen.getByText(/matched by exact words only/)).toBeInTheDocument();
  });
});

describe("SourcePanel", () => {
  it("shows the chosen cited source and steps through the others", async () => {
    const onChange = vi.fn();
    render(<SourcePanel citations={citations} active={2} onChange={onChange} answer="Budget is 600,000 credits." />);
    expect(screen.getByText("Source 2 of 2")).toBeInTheDocument();
    expect(screen.getByText("Section: Budget")).toBeInTheDocument();
    expect(screen.getByText("600,000").tagName).toBe("MARK");
    await userEvent.click(screen.getByRole("button", { name: "Next source" }));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it("is a dialog on phones that closes on Escape", async () => {
    const onClose = vi.fn();
    render(<SourcePanel sheet citations={citations} active={1} onChange={vi.fn()} onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Source 1 of 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close source" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

describe("DocAnswer", () => {
  it("shows the passages themselves when written answers are paused", () => {
    render(<DocAnswer message={{ role: "assistant", content: "x", kind: "passages", resumesAt: "2099-01-01T08:00:00Z", citations }} />);
    expect(screen.getByText(/Written answers are back at/)).toBeInTheDocument();
    expect(screen.getByText("Revenue was 3.4 million credits.")).toBeInTheDocument();
  });

  it("names the model and offers the trace once the answer is complete", () => {
    render(<DocAnswer message={{ role: "assistant", content: "Opens in September [1].", citations, retrieval, model: "m-1" }} />);
    expect(screen.getByText("Answered by m-1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /How this answer was found/ })).toBeInTheDocument();
  });

  it("says what it is doing before any text arrives", () => {
    render(<DocAnswer message={{ role: "assistant", content: "", streaming: true }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Finding the passages…");
  });
});

describe("trace when the files hold no answer", () => {
  it("says what was checked instead of how the answer was found", async () => {
    const retrieval = { mode: "hybrid", passages: [{ source: "t.pdf", page: 1, number: 1, match: "both", strength: 0.9, kept: true }] };
    render(<TracePanel retrieval={retrieval} citations={[{ number: 1, cited: false }]} model="m" />);
    await userEvent.click(screen.getByRole("button", { name: /What was checked/ }));
    expect(screen.getByText(/1 read · none had the answer/)).toBeInTheDocument();
    expect(screen.getByText(/none of them answers the question/)).toBeInTheDocument();
  });
});

describe("an answer the files didn't hold", () => {
  it("says so without claiming the file lacks it, and offers the closest passages", async () => {
    const message = {
      role: "assistant", kind: "not_found",
      content: "I couldn’t find this in your files. Here are the closest passages.",
      citations: [{ number: 1, source: "ticket.pdf", page: 1, chunk: "Ticket Fare ₹ 490.00", cited: false }],
      retrieval: { mode: "hybrid", passages: [] },
    };
    render(<DocAnswer message={message} onCite={() => {}} />);
    expect(screen.getByText(/couldn’t find this in your files/)).toBeInTheDocument();
    expect(screen.queryByText(/not available/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /How this answer was found/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("Closest passages (1)"));
    expect(screen.getByText("Ticket Fare ₹ 490.00")).toBeVisible();
  });
});
