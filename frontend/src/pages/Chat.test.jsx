// No empty sessions from just opening a page; the model that answered is shown;
// answers stream in; a failed first message leaves nothing behind.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as chatApi from "../api/chat";
import { ApiError } from "../api/client";
import * as imageApi from "../api/image";
import * as sessionsApi from "../api/sessions";
import Chat from "./Chat";
import ImageQuery from "./ImageQuery";
import TextToImage from "./TextToImage";

vi.mock("../api/chat", () => ({ streamChat: vi.fn() }));
vi.mock("../api/health", () => ({
  serverStatus: () => "ready", wakeServer: vi.fn().mockResolvedValue(), holdQuestion: () => () => {},
}));
vi.mock("../api/image", () => ({ queryImage: vi.fn(), generateImage: vi.fn(),
  getImageStatus: vi.fn().mockResolvedValue({ available: true, resumes_at: null }) }));
vi.mock("../api/sessions", () => ({ createSession: vi.fn(), getSession: vi.fn(), deleteSession: vi.fn().mockResolvedValue({}) }));

const renderAt = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);
const streams = (reply, model = "gemini-3.1-flash-lite") => async (_m, _h, _s, handlers) => {
  handlers.model?.({ model });
  for (const word of reply.split(" ")) handlers.delta?.({ text: word + " " });
  return { reply, model, saved: true };
};

describe("Chat", () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

  it("opening Chat creates nothing; the first message creates one session", async () => {
    sessionsApi.createSession.mockResolvedValue({ id: "s1" });
    chatApi.streamChat.mockImplementation(streams("Hello!"));
    renderAt(<Chat />);
    expect(sessionsApi.createSession).not.toHaveBeenCalled();

    await userEvent.type(screen.getByRole("textbox"), "hi{Enter}");
    expect(await screen.findByText("Hello!")).toBeInTheDocument();
    expect(sessionsApi.createSession).toHaveBeenCalledTimes(1);
    expect(chatApi.streamChat.mock.calls[0].slice(0, 3)).toEqual(["hi", [], "s1"]);

    await userEvent.type(screen.getByRole("textbox"), "again{Enter}");
    await screen.findAllByText("Hello!");
    expect(sessionsApi.createSession).toHaveBeenCalledTimes(1);  // reused
  });

  it("shows which model answered", async () => {
    sessionsApi.createSession.mockResolvedValue({ id: "s1" });
    chatApi.streamChat.mockImplementation(streams("Hello!"));
    renderAt(<Chat />);
    await userEvent.type(screen.getByRole("textbox"), "hi{Enter}");
    expect(await screen.findByText("Answered by gemini-3.1-flash-lite")).toBeInTheDocument();
  });

  it("removes the empty session when the first message fails, and keeps the question", async () => {
    sessionsApi.createSession.mockResolvedValue({ id: "s1" });
    chatApi.streamChat.mockRejectedValue(new ApiError("quota", { status: 429, type: "LLMQuotaError", retryAfter: 600 }));
    renderAt(<Chat />);
    await userEvent.type(screen.getByRole("textbox"), "hi{Enter}");
    expect(await screen.findByText(/AI answers are back at/)).toBeInTheDocument();
    expect(sessionsApi.deleteSession).toHaveBeenCalledWith("s1");
    expect(screen.getByText("hi")).toBeInTheDocument();
  });

  it("says when the chat can't be saved, but still answers", async () => {
    sessionsApi.createSession.mockRejectedValue(new ApiError("down", { status: 500, type: "InternalServerError" }));
    chatApi.streamChat.mockImplementation(streams("Still here."));
    renderAt(<Chat />);
    await userEvent.type(screen.getByRole("textbox"), "hi{Enter}");
    expect(await screen.findByText("Still here.")).toBeInTheDocument();
    expect(screen.getByText(/Not saving this chat/)).toBeInTheDocument();
  });

  it("Images and Generate never create sessions", async () => {
    imageApi.queryImage.mockResolvedValue({ answer: "Three bars.", model: "gemini-2.5-flash" });
    renderAt(<ImageQuery />);
    renderAt(<TextToImage />);
    await screen.findAllByRole("button");
    expect(sessionsApi.createSession).not.toHaveBeenCalled();
    expect(sessionsApi.getSession).not.toHaveBeenCalled();
  });
});
