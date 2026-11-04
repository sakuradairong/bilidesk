// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { WatchLaterPage } from "./WatchLaterPage";
import { useAuthStore } from "@/stores/auth";
import { apiResult, deferred, profile } from "@/test/fixtures";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const api = vi.mocked(invoke);
beforeEach(() => {
  api.mockReset().mockImplementation(async (cmd, args) => apiResult(cmd, args as Record<string, unknown>));
  useAuthStore.setState({ profile, authReady: true });
});
afterEach(cleanup);
const clearCalls = () => api.mock.calls.filter(([cmd]) => cmd === "watchlater_clear");
async function setup() {
  render(<MemoryRouter><WatchLaterPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "清空" }));
  return screen.getByRole("dialog");
}

it("requires confirmation and cancellation sends no destructive request", async () => {
  const dialog = await setup();
  expect(clearCalls()).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(clearCalls()).toHaveLength(0);
  expect(screen.getByText("共 1 个稿件")).toBeTruthy();
});

it("sends one request, locks dismissal while pending and clears only after success", async () => {
  const request = deferred<void>();
  api.mockImplementation(async (cmd, args) => cmd === "watchlater_clear" ? request.promise : apiResult(cmd, args as Record<string, unknown>));
  const dialog = await setup();
  const confirm = within(dialog).getByRole("button", { name: "确认清空" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(clearCalls()).toHaveLength(1);
  expect((within(dialog).getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  await act(async () => { request.resolve(); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("稍后再看是空的")).toBeTruthy();
});

it("keeps the list and confirmation open on failure and allows retry", async () => {
  let fail = true;
  api.mockImplementation(async (cmd, args) => {
    if (cmd === "watchlater_clear" && fail) throw new Error("clear failed");
    return apiResult(cmd, args as Record<string, unknown>);
  });
  const dialog = await setup();
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "确认清空" })); });
  expect(within(dialog).getByRole("alert").textContent).toContain("clear failed");
  expect(screen.getByText("共 1 个稿件")).toBeTruthy();
  fail = false;
  await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: "确认清空" })); });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(clearCalls()).toHaveLength(2);
});
