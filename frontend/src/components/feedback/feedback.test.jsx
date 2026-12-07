import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { localTime } from "../../utils/time";
import { ErrorNotice, NotSavingNotice } from "./ConversationNotices";
import Notice from "./Notice";

describe("Notice", () => {
  it("announces itself and offers its actions", async () => {
    const onDismiss = vi.fn();
    render(<Notice kind="bad" title="Add the files again" onDismiss={onDismiss}>Earlier answers stay.</Notice>);
    expect(screen.getByRole("status")).toHaveTextContent("Add the files again");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalled();
  });
});

describe("ErrorNotice", () => {
  it("offers a retry for a busy AI service", async () => {
    const onRetry = vi.fn();
    render(<ErrorNotice error={new ApiError("x", { status: 503, type: "LLMUnavailableError" })} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("asks for the files again when the index is gone", async () => {
    const onReupload = vi.fn();
    render(<ErrorNotice error={new ApiError("gone", { status: 404, type: "SessionNotFoundError" })} onReupload={onReupload} />);
    expect(screen.getByText("These files are no longer on the server")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add the files again" }));
    expect(onReupload).toHaveBeenCalled();
  });

  it("counts down instead of offering a button when busy for a moment", () => {
    render(<ErrorNotice error={new ApiError("x", { status: 429, type: "RateLimitError", retryAfter: 12 })} retryIn={12} onCancelRetry={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Sending again in 12 s");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("gives the AI reset in local time and no retry", () => {
    render(<ErrorNotice error={new ApiError("x", { status: 429, type: "LLMQuotaError", retryAfter: 3600 })} onRetry={vi.fn()} />);
    expect(screen.getByText(/AI answers are back at/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

it("NotSavingNotice says answers still work", () => {
  render(<NotSavingNotice onDismiss={vi.fn()} />);
  expect(screen.getByRole("status")).toHaveTextContent("Not saving this chat. Answers still work.");
});

describe("localTime", () => {
  const now = new Date(2026, 11, 7, 16, 0);
  it("says today or tomorrow, rounded to the minute", () => {
    expect(localTime(new Date(2026, 11, 7, 18, 29, 58), now)).toMatch(/6:30\s?PM today/);
    expect(localTime(new Date(2026, 11, 8, 5, 30), now)).toMatch(/5:30\s?AM tomorrow/);
  });
  it("is empty for a bad date", () => expect(localTime("nope", now)).toBe(""));
});
