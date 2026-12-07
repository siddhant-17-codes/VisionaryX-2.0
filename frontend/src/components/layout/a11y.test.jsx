// Keyboard and screen-reader access to the sidebar, navbar and uploaders.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PDFUploader from "../pdf/PDFUploader";
import Navbar from "./Navbar";
import Sidebar from "./Sidebar";

const removeSession = vi.fn();
let historyError = false;
vi.mock("../../context/SessionContext", () => ({
  useSessionContext: () => ({
    sessions: [{ id: "s1", title: "Orchard report", mode: "pdf" }],
    historyError,
    removeSession,
  }),
}));
vi.mock("../../api/status", () => ({
  useServiceStatus: () => ({ server: "ready", status: { history: "ok", ai: { state: "ok" }, images: { state: "ok" } } }),
}));

const inRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("Sidebar", () => {
  beforeEach(() => { removeSession.mockClear(); historyError = false; });
  afterEach(() => vi.restoreAllMocks());

  it("lets the keyboard reach each conversation", () => {
    inRouter(<Sidebar />);
    expect(screen.getByRole("button", { name: "Orchard report" })).toBeInTheDocument();
  });

  it("says that history is kept per browser and that the server is awake", () => {
    inRouter(<Sidebar />);
    expect(screen.getByText(/Your history is saved in this browser only/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Server awake");
  });

  it("explains in place when the history can't be loaded", () => {
    historyError = true;
    inRouter(<Sidebar />);
    expect(screen.getByText(/History can’t be loaded right now/)).toBeInTheDocument();
  });

  it("names the four tools", () => {
    inRouter(<Sidebar />);
    for (const name of ["Documents", "Chat", "Images", "Generate"]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
  });

  it("labels delete and asks before deleting", async () => {
    inRouter(<Sidebar />);
    const del = screen.getByRole("button", { name: "Delete conversation: Orchard report" });
    vi.spyOn(window, "confirm").mockReturnValueOnce(false);
    await userEvent.click(del);
    expect(removeSession).not.toHaveBeenCalled();
    vi.spyOn(window, "confirm").mockReturnValueOnce(true);
    await userEvent.click(del);
    expect(removeSession).toHaveBeenCalledWith("s1");
  });

  it("keeps delete visible on touch screens (hidden only from md up until hover or focus)", () => {
    inRouter(<Sidebar />);
    const del = screen.getByRole("button", { name: /Delete conversation/ });
    expect(del).toHaveClass("md:opacity-0", "md:group-hover:opacity-100", "focus:opacity-100");
    expect(del).not.toHaveClass("opacity-0");
  });
});

describe("Navbar", () => {
  it("labels the icon-only menu button and opens the menu", async () => {
    inRouter(<Navbar />);
    const button = screen.getByRole("button", { name: "Open menu" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows the name the same way everywhere", () => {
    inRouter(<Navbar />);
    const home = screen.getByRole("link", { name: "VisionaryX home" });
    expect(home).toHaveTextContent("VisionaryX");
    expect(home.querySelector(".text-brand")).toHaveTextContent(/^X$/);
  });
});

describe("PDFUploader", () => {
  it("opens the file picker from the keyboard", async () => {
    render(<PDFUploader onUpload={vi.fn()} loading={false} />);
    const zone = screen.getByRole("button", { name: "Add PDF or Word files" });
    const click = vi.spyOn(zone.querySelector("input[type=file]"), "click");
    zone.focus();
    await userEvent.keyboard("{Enter}");
    expect(click).toHaveBeenCalled();
  });

  it("lists each file with its progress while reading", () => {
    render(<PDFUploader onUpload={vi.fn()} loading={true} pendingFiles={["a.pdf", "b.docx"]} />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Reading your files");
    expect(screen.getAllByText("reading…")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Add PDF or Word files" })).toBeNull();
  });

  it("offers the sample files", async () => {
    const onSamples = vi.fn();
    render(<PDFUploader onUpload={vi.fn()} onSamples={onSamples} loading={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Try it with sample files" }));
    expect(onSamples).toHaveBeenCalled();
  });
});
