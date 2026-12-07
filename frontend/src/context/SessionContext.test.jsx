import { act, render, screen } from "@testing-library/react";
import toast from "react-hot-toast";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import * as sessionsApi from "../api/sessions";
import { SessionProvider, useSessionContext } from "./SessionContext";

function Probe() {
  const { historyError, sessions } = useSessionContext();
  return <p>{historyError ? "history down" : `${sessions.length} sessions`}</p>;
}

describe("SessionProvider", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(toast, "error").mockImplementation(() => ""); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it("marks the history as unavailable instead of showing a toast every 30 s", async () => {
    vi.spyOn(sessionsApi, "listSessions").mockRejectedValue(new ApiError("Could not reach the server."));
    render(<SessionProvider><Probe /></SessionProvider>);
    await act(async () => { await vi.advanceTimersByTimeAsync(95000); });
    expect(sessionsApi.listSessions.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByText("history down")).toBeInTheDocument();
  });

  it("refreshes at once when a page announces a new conversation", async () => {
    const list = vi.spyOn(sessionsApi, "listSessions").mockResolvedValue([]);
    render(<SessionProvider><Probe /></SessionProvider>);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    list.mockResolvedValue([{ id: "a" }]);
    await act(async () => { window.dispatchEvent(new Event("vx:sessions-changed")); await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText("1 sessions")).toBeInTheDocument();
  });
});
