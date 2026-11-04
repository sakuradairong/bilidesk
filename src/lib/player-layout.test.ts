import { describe, expect, it } from "vitest";

import { groupHistory } from "./history-groups";
import { isCurrentSearchRequest, nextSearchRequest } from "./search-race";
import { OFFSCREEN_STAGE, stageBounds, stageIsBlocked } from "./stage-block";
import { watchProgress } from "./watch-progress";

describe("watchProgress", () => {
  it("treats a negative progress as finished, zero as unwatched, and a positive value as a ratio", () => {
    expect(watchProgress(-1, 100)).toEqual({ state: "finished", ratio: 1 });
    expect(watchProgress(0, 100)).toEqual({ state: "unwatched", ratio: 0 });
    expect(watchProgress(25, 100)).toEqual({ state: "partial", ratio: 0.25 });
  });
});

describe("groupHistory", () => {
  const now = new Date(2026, 10, 4, 15, 0, 0);

  it("groups entries into today, yesterday, and earlier", () => {
    const groups = groupHistory(
      [
        entry("early", Math.floor(now.getTime() / 1000) - 3 * 86_400),
        entry("today", Math.floor(now.getTime() / 1000) - 60),
        entry("yesterday", Math.floor(now.getTime() / 1000) - 86_400),
      ],
      now,
    );

    expect(groups.map((group) => group.label)).toEqual(["今天", "昨天", "更早"]);
    expect(groups.map((group) => group.items.map((item) => item.bvid))).toEqual([
      ["today"],
      ["yesterday"],
      ["early"],
    ]);
  });
});

describe("stageBounds", () => {
  const stage = { x: 24, y: 78, width: 960, height: 540 };

  it("parks the native window offscreen while login, a drawer, or settings block the stage", () => {
    expect(stageBounds(stage, null)).toEqual(stage);
    expect(stageBounds(stage, "login")).toEqual(OFFSCREEN_STAGE);
    expect(stageIsBlocked("drawer")).toBe(true);
    expect(stageIsBlocked(null)).toBe(false);
  });
});

describe("search requests", () => {
  it("ignores a response that is no longer the latest keyword request", () => {
    const first = nextSearchRequest(0);
    const second = nextSearchRequest(first);
    expect(isCurrentSearchRequest(first, second)).toBe(false);
    expect(isCurrentSearchRequest(second, second)).toBe(true);
  });
});

function entry(bvid: string, viewedAt: number) {
  return {
    bvid,
    title: bvid,
    cover: "",
    owner: "",
    viewed_at: viewedAt,
  };
}
