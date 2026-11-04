export type WatchProgress = {
  state: "finished" | "unwatched" | "partial";
  ratio: number;
};

export function watchProgress(progress: number, duration: number): WatchProgress {
  if (progress < 0) return { state: "finished", ratio: 1 };
  if (progress === 0 || duration <= 0) return { state: "unwatched", ratio: 0 };
  return {
    state: "partial",
    ratio: Math.min(Math.max(progress / duration, 0), 1),
  };
}
