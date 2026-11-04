// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { PlayerPage } from "./PlayerPage";
import { useAuthStore } from "@/stores/auth";
import { apiResult, deferred, profile, relation } from "@/test/fixtures";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock("@/lib/useStageBounds", () => ({ useStageBounds: vi.fn() }));
const api = vi.mocked(invoke);
beforeEach(() => {
  api.mockReset().mockImplementation(async (command, args) => apiResult(command, args as Record<string, unknown>));
  useAuthStore.setState({ profile, authReady: true, loginOpen: false });
});
afterEach(cleanup);

async function setup() {
  const router = createMemoryRouter([{ path: "/watch/:bvid", element: <PlayerPage /> }], { initialEntries: ["/watch/BV1"] });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(api).toHaveBeenCalledWith("archive_relation", { aid: 1 }));
  return router;
}
const button = (name: string) => screen.getByRole("button", { name });
const calls = (command: string) => api.mock.calls.filter(([cmd]) => cmd === command);

describe("player interaction lifecycle", () => {
  it("ignores old relation and follow responses after navigating to a new video", async () => {
    const oldRelation = deferred<typeof relation>();
    const oldCard = deferred<{ following: boolean }>();
    api.mockImplementation(async (cmd, args) => {
      const values = args as Record<string, unknown>;
      if (cmd === "archive_relation" && values.aid === 1) return oldRelation.promise;
      if (cmd === "user_card" && values.mid === 1) return oldCard.promise;
      return apiResult(cmd, values);
    });
    const router = await setup();
    await act(async () => { await router.navigate("/watch/BV2"); });
    await waitFor(() => expect(api).toHaveBeenCalledWith("archive_relation", { aid: 2 }));
    await act(async () => {
      oldRelation.resolve({ ...relation, liked: true, coin_count: 2, faved: true });
      oldCard.resolve({ following: true });
    });
    for (const name of ["点赞", "投币", "收藏", "关注"]) expect(button(name).getAttribute("aria-pressed")).toBe("false");
    await act(async () => { fireEvent.click(button("点赞")); });
    expect(api).toHaveBeenCalledWith("archive_like", { aid: 2, unlike: false });
  });

  it("ignores successful or failed mutations belonging to a previous video", async () => {
    const like = deferred<void>();
    const follow = deferred<void>();
    api.mockImplementation(async (cmd, args) => {
      if (cmd === "archive_like") return like.promise;
      if (cmd === "follow_mod") return follow.promise;
      return apiResult(cmd, args as Record<string, unknown>);
    });
    const router = await setup();
    fireEvent.click(button("点赞"));
    fireEvent.click(button("关注"));
    await act(async () => { await router.navigate("/watch/BV2"); });
    await waitFor(() => expect(api).toHaveBeenCalledWith("archive_relation", { aid: 2 }));
    await act(async () => { like.resolve(); follow.reject(new Error("stale failure")); });
    expect(button("点赞").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not let an initial relation query overwrite a newer mutation", async () => {
    const query = deferred<typeof relation>();
    api.mockImplementation(async (cmd, args) => cmd === "archive_relation" ? query.promise : apiResult(cmd, args as Record<string, unknown>));
    await setup();
    await act(async () => { fireEvent.click(button("点赞")); });
    await act(async () => { query.resolve(relation); });
    expect(button("点赞").getAttribute("aria-pressed")).toBe("true");
  });

  it.each([
    ["点赞", "archive_like"], ["投币", "archive_coin"], ["收藏", "archive_fav"],
    ["关注", "follow_mod"], ["三连", "archive_triple"], ["稍后再看", "watchlater_save"],
    ["发送弹幕", "danmaku_send"], ["发送评论", "reply_add"],
  ])("reports %s failure without changing successful-state UI or discarding drafts", async (name, command) => {
    api.mockImplementation(async (cmd, args) => {
      if (cmd === command) throw { code: "api", message: "injected failure" };
      return apiResult(cmd, args as Record<string, unknown>);
    });
    await setup();
    fireEvent.change(screen.getByRole("textbox", { name: "发弹幕" }), { target: { value: "弹幕草稿" } });
    fireEvent.change(screen.getByRole("textbox", { name: "发表评论" }), { target: { value: "评论草稿" } });
    await act(async () => { fireEvent.click(button(name)); });
    expect(screen.getByRole("alert").textContent).toContain("injected failure");
    expect((screen.getByRole("textbox", { name: "发弹幕" }) as HTMLInputElement).value).toBe("弹幕草稿");
    expect((screen.getByRole("textbox", { name: "发表评论" }) as HTMLInputElement).value).toBe("评论草稿");
    expect(button("点赞").getAttribute("aria-pressed")).toBe("false");
  });

  it("opens login on expiry, then reloads relation after signing in", async () => {
    let expired = true;
    api.mockImplementation(async (cmd, args) => {
      if (cmd === "archive_like" && expired) throw { code: "unauthenticated", message: "expired" };
      if (cmd === "archive_relation" && !expired) return { ...relation, liked: true };
      return apiResult(cmd, args as Record<string, unknown>);
    });
    await setup();
    await act(async () => { fireEvent.click(button("点赞")); });
    expect(useAuthStore.getState().loginOpen).toBe(true);
    expect(useAuthStore.getState().profile).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("登录");
    expired = false;
    await act(async () => { useAuthStore.setState({ profile: { ...profile }, loginOpen: false }); });
    expect(button("点赞").getAttribute("aria-pressed")).toBe("true");
  });

  it("blocks duplicate mutations and synchronizes triple state", async () => {
    const result = deferred<{ like: boolean; coin: boolean; fav: boolean }>();
    api.mockImplementation(async (cmd, args) => cmd === "archive_triple" ? result.promise : apiResult(cmd, args as Record<string, unknown>));
    await setup();
    fireEvent.click(button("三连"));
    fireEvent.click(button("三连"));
    expect(calls("archive_triple")).toHaveLength(1);
    await act(async () => { result.resolve({ like: true, coin: true, fav: true }); });
    for (const name of ["点赞", "投币", "收藏"]) expect(button(name).getAttribute("aria-pressed")).toBe("true");
    expect(button("已三连")).toBeTruthy();
  });

  it("uses one chrome row and does not toggle theater while typing T", async () => {
    await setup();
    expect(document.querySelectorAll(".window-titlebar")).toHaveLength(1);
    expect(document.querySelector(".player-topbar")).toBeNull();
    expect(document.querySelector(".window-titlebar")?.contains(button("返回"))).toBe(true);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "发表评论" }), { code: "KeyT", key: "t" });
    expect(button("宽屏").getAttribute("aria-pressed")).toBe("false");
    fireEvent.keyDown(document.body, { code: "KeyT", key: "t" });
    expect(button("宽屏").getAttribute("aria-pressed")).toBe("true");
  });
});
