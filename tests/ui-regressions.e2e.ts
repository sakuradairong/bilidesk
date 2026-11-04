import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  // Native IPC is mocked; these tests verify WebView layout/interaction, not mpv.
  await page.addInitScript(() => {
    const host = window as unknown as Record<string, unknown>;
    const callbacks = new Map<number, (event: unknown) => void>();
    const listeners = new Map<string, number>();
    let sequence = 0;
    const card = (id: number) => ({
      bvid: `BV${id}`, aid: id, title: `视频${id}`, owner: `作者${id}`,
      mid: id, cover: "", duration: 120, views: 10,
    });
    host.__testCalls = [];
    host.__testRejections = [];
    window.addEventListener("unhandledrejection", (event) => {
      (host.__testRejections as string[]).push(String(event.reason));
    });
    host.__testProgress = (time: number) => {
      const callback = callbacks.get(listeners.get("player-progress") ?? -1);
      callback?.({ event: "player-progress", id: 1, payload: { time, duration: 120, volume: 80, paused: false } });
    };
    host.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
    host.__TAURI_INTERNALS__ = {
      transformCallback(callback: (event: unknown) => void) { callbacks.set(++sequence, callback); return sequence; },
      unregisterCallback(id: number) { callbacks.delete(id); },
      async invoke(command: string, args: Record<string, unknown> = {}) {
        (host.__testCalls as unknown[]).push({ command, args });
        if (command === "plugin:event|listen") { listeners.set(String(args.event), Number(args.handler)); return sequence; }
        if (command === "settings_get_all") return {};
        if (command === "auth_me") return { is_login: true, mid: 99, name: "测试用户", face: "", vip: false };
        if (command.startsWith("feed_")) {
          const items = Array.from({ length: 40 }, (_, index) => card(index + 1));
          return command === "feed_search" ? { items, page: 1 } : items;
        }
        if (command === "video_view") {
          const id = args.bvid === "BV2" ? 2 : 1;
          return { ...card(id), owner_mid: id, desc: "回归测试", pages: [{ cid: id, page: 1, part: "正片", duration: 120 }], related: [card(id === 1 ? 2 : 1)] };
        }
        if (command === "player_open") {
          const req = args.req as { bvid: string };
          const id = req.bvid === "BV2" ? 2 : 1;
          return { ...card(id), cid: id, pages: [{ cid: id, page: 1, part: "正片", duration: 120 }], qualities: [{ quality: 80, desc: "1080p", codecs: "" }], current_quality: 80 };
        }
        if (command === "archive_relation") return { liked: false, disliked: false, coin_count: 0, faved: false };
        if (command === "user_card") return { mid: args.mid, following: false, name: "作者", face: "", sign: "", level: 1, fans: 0, archive_count: 0 };
        if (command === "reply_list") return { items: [], all_count: 0 };
        if (command === "watchlater_list") return [{ ...card(1), progress: 0, add_time: 1 }];
        return null;
      },
    };
  });
});

test("shell fills the viewport, content scrolls independently, search stays in chrome", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.locator(".video-card-open").first()).toBeVisible();
  await page.getByRole("textbox", { name: "搜索视频" }).fill("query");
  for (const width of [1440, 1120, 960, 720]) {
    await page.setViewportSize({ width, height: 900 });
    const metrics = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const chrome = rect(".window-titlebar");
      const input = rect(".app-search");
      const clear = rect('[aria-label="清空搜索"]');
      const content = document.querySelector(".app-shell-content")!;
      return {
        shellHeight: rect(".app-shell").height, viewport: window.innerHeight,
        top: input.top, bottom: input.bottom, chromeBottom: chrome.bottom,
        clearBottom: clear.bottom, chromeTop: chrome.top,
        documentOverflow: document.documentElement.scrollWidth > window.innerWidth,
        scrollable: content.scrollHeight > content.clientHeight,
      };
    });
    expect(metrics.shellHeight).toBe(metrics.viewport);
    expect(metrics.top).toBeGreaterThanOrEqual(metrics.chromeTop);
    expect(metrics.bottom).toBeLessThanOrEqual(metrics.chromeBottom);
    expect(metrics.clearBottom).toBeLessThanOrEqual(metrics.chromeBottom);
    expect(metrics.documentOverflow).toBe(false);
    expect(metrics.scrollable).toBe(true);
  }
  await page.locator(".app-shell-content").evaluate((element) => { element.scrollTop = 400; });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.locator(".app-shell-content").evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath("shell.png") });
});

test("featured uses all remaining height and preserves slash in comments", async ({ page }, info) => {
  await page.goto("/featured");
  await expect(page.locator(".featured-stage")).toBeVisible();
  const size = await page.locator(".featured-stage").boundingBox();
  expect(size!.height).toBeGreaterThan(400);
  const shell = await page.locator(".app-shell").boundingBox();
  expect(shell!.height).toBe(900);
  await page.getByRole("button", { name: /评/ }).click();
  const input = page.getByRole("textbox", { name: "发表评论" });
  await input.fill("before");
  await input.press("End");
  await input.pressSequentially("/after");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("before/after");
  await expect(page.getByRole("textbox", { name: "搜索视频" })).toHaveValue("");
  await page.screenshot({ path: info.outputPath("featured.png") });
  await page.setViewportSize({ width: 960, height: 600 });
  await expect(page.getByRole("textbox", { name: "发表评论" })).toBeInViewport();
  expect((await page.locator(".featured-stage").boundingBox())!.height).toBeGreaterThan(120);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(600);
});

test("settings preview changes its computed visual styles through the actual controls", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("combobox", { name: "默认字号" }).click();
  await page.getByRole("option", { name: "大", exact: true }).click();
  await page.getByRole("combobox", { name: "透明度" }).click();
  await page.getByRole("option", { name: "半透明" }).click();
  await page.getByRole("switch", { name: /加粗/ }).uncheck();
  await expect(page.locator(".danmaku-preview")).toHaveCSS("font-size", "56px");
  await expect(page.locator(".danmaku-preview")).toHaveCSS("opacity", "0.5");
  await expect(page.locator(".danmaku-preview")).toHaveCSS("font-weight", "400");
});

test("player has one top row and drag preview resists live progress events", async ({ page }, info) => {
  await page.goto("/watch/BV1");
  await expect(page.locator(".player-title")).toHaveText("视频1");
  await expect(page.locator(".window-titlebar")).toHaveCount(1);
  await expect(page.locator(".player-topbar")).toHaveCount(0);
  await expect(page.locator(".window-titlebar").getByRole("button", { name: "返回", exact: true })).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __testProgress: (time: number) => void }).__testProgress(10);
  });
  const slider = page.getByRole("slider", { name: "播放进度" });
  await expect(slider).toBeEnabled();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  const preview = await slider.inputValue();
  await page.evaluate(() => {
    (window as unknown as { __testProgress: (time: number) => void }).__testProgress(11);
  });
  await expect(slider).toHaveValue(preview);
  expect(await page.evaluate(() => (window as unknown as { __testCalls: { command: string }[] }).__testCalls.filter((call) => call.command === "player_seek").length)).toBe(0);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __testCalls: { command: string }[] }).__testCalls.filter((call) => call.command === "player_seek").length)).toBe(1);
  await page.getByRole("textbox", { name: "发表评论" }).fill("text");
  await page.getByRole("textbox", { name: "发表评论" }).press("t");
  await expect(page.getByRole("button", { name: "宽屏", exact: true })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => (window as unknown as { __testRejections: string[] }).__testRejections)).toEqual([]);
  await page.screenshot({ path: info.outputPath("player.png") });
  await page.setViewportSize({ width: 960, height: 600 });
  for (const name of ["返回", "点赞", "稍后再看", "最小化", "最大化", "关闭"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeInViewport();
  }
  expect((await page.locator(".player-stage").boundingBox())!.height).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(600);
});

test("clear watch later requires explicit confirmation", async ({ page }) => {
  await page.goto("/watchlater");
  await page.getByRole("button", { name: "清空", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __testCalls: { command: string }[] }).__testCalls.filter((call) => call.command === "watchlater_clear").length)).toBe(0);
  await page.getByRole("button", { name: "取消", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "清空", exact: true }).click();
  await page.getByRole("button", { name: "确认清空", exact: true }).click();
  await expect(page.getByText("稍后再看是空的", { exact: true })).toBeVisible();
});
