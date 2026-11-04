import { Link } from "react-router-dom";
import { Play } from "lucide-react";
import { mediaSrc } from "@/media";
import { routeSource } from "@/lib/watch";
import { watchProgress } from "@/lib/watch-progress";
import type { VideoCard as VideoCardType } from "@/types";

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatViews(views: number): string {
  if (!views) return "";
  if (views >= 100_000_000) return `${(views / 100_000_000).toFixed(1)}亿`;
  if (views >= 10_000) return `${(views / 10_000).toFixed(1)}万`;
  return String(views);
}

type Props = {
  item: VideoCardType;
  onOpen: (bvid: string) => void;
  rank?: number;
  progress?: number;
};

export function VideoCard({ item, onOpen, rank, progress }: Props) {
  const cover = item.cover ? mediaSrc(item.cover) : "";
  const watched = progress == null ? null : watchProgress(progress, item.duration);
  const owner = item.mid ? (
    <Link
      to={`/space/${item.mid}`}
      state={{ from: routeSource(window.location) }}
      className="video-card-owner"
      onClick={(event) => event.stopPropagation()}
    >
      {item.owner || "未知 UP 主"}
    </Link>
  ) : (
    <span className="video-card-owner">{item.owner || "未知 UP 主"}</span>
  );

  return (
    <article className="video-card">
      <button type="button" className="video-card-open" onClick={() => onOpen(item.bvid)} aria-label={item.title}>
        <span className="video-card-cover">
          {cover ? <img src={cover} alt="" loading="lazy" onError={(event) => event.currentTarget.remove()} /> : null}
          {item.views > 0 ? <span className="video-card-views"><Play aria-hidden="true" />{formatViews(item.views)}</span> : null}
          {item.duration > 0 ? <span className="video-card-duration">{formatDuration(item.duration)}</span> : null}
          {watched?.state === "finished" ? <span className="video-card-done">已看完</span> : null}
          {watched?.state === "partial" ? (
            <span
              className="video-card-progress"
              data-ratio={Math.round(watched.ratio * 100)}
            />
          ) : null}
          {rank ? <span className={`video-rank${rank <= 3 ? " is-top" : ""}`}>{rank}</span> : null}
        </span>
        <strong>{item.title}</strong>
      </button>
      {owner}
    </article>
  );
}
