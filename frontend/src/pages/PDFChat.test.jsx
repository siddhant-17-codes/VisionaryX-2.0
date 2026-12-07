// The whole Documents flow against a mocked API: samples, a streamed answer with
// citations, the source shown beside it, passages-only answers, and a lost index.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as pdfApi from "../api/pdf";
import * as sessionsApi from "../api/sessions";
import PDFChat from "./PDFChat";

vi.mock("../api/pdf", () => ({ uploadPDFs: vi.fn(), openSamples: vi.fn(), streamPDF: vi.fn(), removePDF: vi.fn() }));
vi.mock("../api/sessions", () => ({
  createSession: vi.fn().mockResolvedValue({ id: "c1" }), getSession: vi.fn().mockRejectedValue(new Error("none")),
}));
vi.mock("../api/health", () => ({
  serverStatus: () => "ready", wakeServer: vi.fn().mockResolvedValue(), holdQuestion: () => () => {},
}));

const SAMPLES = { session_id: "i1", questions: ["When will it open?"], files: ["plan.docx", "report.pdf"], skipped: [], saved: true };
const citations = [
  { number: 1, source: "plan.docx", page: 0, section: "Schedule", chunk: "Due to open on 1 September 2026.", cited: true, match: "both", strength: 1 },
  { number: 2, source: "plan.docx", page: 0, section: "Budget", chunk: "Budget 600,000 credits.", cited: true, match: "words", strength: 0.8 },
];
const retrieval = { mode: "hybrid", passages: citations.map((c) => ({ ...c, kept: true })) };
const ANSWER = "Opens on 1 September 2026. [1] Budget is 600,000 credits. [2]";

function answers(final) {
  return async (_i, _q, _h, _c, handlers) => {
    handlers.retrieval?.(retrieval);
    handlers.model?.({ model: "gemini-2.5-flash" });
    handlers.delta?.({ text: ANSWER });
    return final;
  };
}

const page = () => render(<MemoryRouter><PDFChat /></MemoryRouter>);

describe("Documents", () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); window.matchMedia = () => ({ matches: true }); });

  it("opens the samples, streams an answer and shows its first source", async () => {
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    pdfApi.streamPDF.mockImplementation(answers({
      answer: ANSWER, citations, retrieval, model: "gemini-2.5-flash", kind: "answer", saved: true,
    }));
    page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    await userEvent.click(await screen.findByRole("button", { name: "When will it open?" }));

    expect(await screen.findByText("Answered by gemini-2.5-flash")).toBeInTheDocument();
    const source = screen.getByRole("complementary", { name: "Source" });
    expect(within(source).getByText("Source 1 of 2")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Show source 2" }));
    expect(within(source).getByText("Section: Budget")).toBeInTheDocument();
  });

  it("reopens a saved conversation with its sources still clickable", async () => {
    localStorage.setItem("vx_active_pdf_session", "c9");
    sessionsApi.getSession.mockResolvedValueOnce({
      id: "c9", session_id: "i9", documents: ["plan.docx"],
      messages: [
        { role: "user", content: "When will it open?" },
        { role: "assistant", content: ANSWER, model: "gemini-2.5-flash", kind: "answer", citations, retrieval },
      ],
    });
    page();
    expect(await screen.findByText("Source 1 of 2")).toBeInTheDocument();  // opened beside the answer
    await userEvent.click(screen.getByRole("button", { name: "Show source 2" }));
    const source = screen.getByRole("complementary", { name: "Source" });
    expect(within(source).getByText("Section: Budget")).toBeInTheDocument();
  });

  it("adds files to the open conversation and keeps its answers", async () => {
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    pdfApi.streamPDF.mockImplementation(answers({ answer: ANSWER, citations, retrieval, model: "m", kind: "answer", saved: true }));
    pdfApi.uploadPDFs.mockResolvedValue({ ...SAMPLES, session_id: "i2", files: [...SAMPLES.files, "new.pdf"] });
    const { container } = page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    await userEvent.click(await screen.findByRole("button", { name: "When will it open?" }));
    await screen.findByText("Answered by m");
    await userEvent.upload(container.querySelector("header input[type=file]"), new File(["x"], "new.pdf", { type: "application/pdf" }));
    await screen.findByText("new.pdf");
    expect(pdfApi.uploadPDFs).toHaveBeenCalledWith(expect.any(Array), "c1", "i1");  // same conversation, added to its index
    expect(screen.getByText("Answered by m")).toBeInTheDocument();  // the answer so far stays
    expect(screen.getByText("plan.docx")).toBeInTheDocument();
  });

  it("removes a wrong file and keeps the conversation", async () => {
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    pdfApi.removePDF.mockResolvedValue({ ...SAMPLES, session_id: "i3", files: ["report.pdf"], questions: [] });
    window.confirm = vi.fn(() => true);
    page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    expect(await screen.findByText("2 of 5 files")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove plan.docx" }));
    expect(pdfApi.removePDF).toHaveBeenCalledWith("i1", "plan.docx", "c1");
    expect(await screen.findByText("1 of 5 files")).toBeInTheDocument();
    expect(screen.queryByText("plan.docx")).not.toBeInTheDocument();

    // The last file too: the answers stay and the upload box comes back in this conversation.
    pdfApi.uploadPDFs.mockResolvedValue({ ...SAMPLES, session_id: "i4", files: ["right.pdf"] });
    await userEvent.click(screen.getByRole("button", { name: "Remove report.pdf" }));
    expect(pdfApi.removePDF).toHaveBeenCalledTimes(1);  // nothing to ask the server
    const input = (await screen.findByRole("button", { name: "Add PDF or Word files" })).querySelector("input");
    await userEvent.upload(input, new File(["x"], "right.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("right.pdf")).toBeInTheDocument();
    expect(pdfApi.uploadPDFs).toHaveBeenLastCalledWith(expect.any(Array), "c1", null);  // same conversation, new files
  });

  it("stops adding at five files", async () => {
    pdfApi.openSamples.mockResolvedValue({ ...SAMPLES, files: ["1.pdf", "2.pdf", "3.pdf", "4.pdf", "5.pdf"] });
    page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    expect(await screen.findByRole("button", { name: "Add files" })).toBeDisabled();
  });

  it("opens the landing page's samples once, in a new conversation", async () => {
    localStorage.setItem("vx_active_pdf_session", "old");
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    render(
      <MemoryRouter initialEntries={[{ pathname: "/workspace/pdf", state: { samples: true } }]}>
        <PDFChat />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("button", { name: "When will it open?" })).toBeInTheDocument();
    expect(sessionsApi.getSession).not.toHaveBeenCalled();  // the last conversation is not reopened
    expect(pdfApi.openSamples).toHaveBeenCalledTimes(1);
  });

  it("lists files that could not be read", async () => {
    pdfApi.uploadPDFs.mockResolvedValue({ ...SAMPLES, files: ["a.pdf"], skipped: [{ filename: "scan.pdf", reason: "No readable text; it looks scanned." }] });
    page();
    const input = screen.getByRole("button", { name: "Add PDF or Word files" }).querySelector("input");
    await userEvent.upload(input, [new File(["x"], "a.pdf", { type: "application/pdf" }), new File(["y"], "scan.pdf", { type: "application/pdf" })]);
    expect(await screen.findByText("1 of 2 files are ready to ask about")).toBeInTheDocument();
    expect(screen.getByText(/it looks scanned/)).toBeInTheDocument();
  });

  it("shows passages when written answers are paused", async () => {
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    pdfApi.streamPDF.mockResolvedValue({ answer: "paused", citations, retrieval, kind: "passages", resumes_at: "2099-01-01T08:00:00Z", saved: true });
    page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    await userEvent.type(await screen.findByRole("textbox"), "When?{Enter}");
    expect(await screen.findByText(/Written answers are back at/)).toBeInTheDocument();
    expect(screen.getByText("Budget 600,000 credits.")).toBeInTheDocument();
  });

  it("keeps the conversation and asks for the files when the index is gone", async () => {
    pdfApi.openSamples.mockResolvedValue(SAMPLES);
    pdfApi.streamPDF.mockRejectedValue(new ApiError("gone", { status: 404, type: "SessionNotFoundError" }));
    page();
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    await userEvent.type(await screen.findByRole("textbox"), "When?{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Add the files again" }));
    expect(screen.getByRole("button", { name: "Add PDF or Word files" })).toBeInTheDocument();
    expect(screen.getByText("When?")).toBeInTheDocument();
  });
});
