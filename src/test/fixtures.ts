import type { Profile, VideoDetail } from "@/types";

export const profile: Profile = { is_login: true, mid: 99, name: "测试用户", face: "", vip: false };
export const relation = { liked: false, disliked: false, coin_count: 0, faved: false };

export function video(id = 1): VideoDetail {
  return {
    bvid: `BV${id}`, aid: id, title: `视频${id}`, cover: "", owner: `作者${id}`,
    owner_mid: id, duration: 120, desc: "测试简介",
    pages: [{ cid: id, page: 1, part: "正片", duration: 120 }],
    related: [{ bvid: id === 1 ? "BV2" : "BV1", title: "下一条", cover: "", owner: "作者", duration: 120, views: 1 }],
  };
}

export function apiResult(command: string, args?: Record<string, unknown>): unknown {
  if (command === "auth_me") return profile;
  if (command === "settings_get_all") return {};
  if (command === "video_view") return video(args?.bvid === "BV2" ? 2 : 1);
  if (command === "player_open") {
    const req = args?.req as { bvid: string; cid?: number } | undefined;
    const detail = video(req?.bvid === "BV2" ? 2 : 1);
    return { ...detail, cid: req?.cid ?? detail.pages[0].cid, current_quality: 80, qualities: [{ quality: 80, desc: "1080p", codecs: "" }] };
  }
  if (command === "archive_relation") return { ...relation };
  if (command === "archive_triple") return { like: true, coin: true, fav: true };
  if (command === "user_card") return { mid: args?.mid, following: false, name: "作者", face: "", sign: "", fans: 0, archive_count: 0 };
  if (command === "reply_list") return { items: [], all_count: 0 };
  if (command === "watchlater_list") return [{ ...video(), progress: 0, add_time: 1 }];
  return null;
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
