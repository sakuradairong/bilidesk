import type { HistoryItem } from "@/types";

export type HistoryGroup = {
  key: "today" | "yesterday" | "earlier";
  label: string;
  items: HistoryItem[];
};

export function groupHistory(items: HistoryItem[], now = new Date()): HistoryGroup[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const today = Math.floor(start.getTime() / 1000);
  const yesterday = today - 86_400;
  const buckets: Record<HistoryGroup["key"], HistoryItem[]> = {
    today: [],
    yesterday: [],
    earlier: [],
  };

  for (const item of [...items].sort((a, b) => b.viewed_at - a.viewed_at)) {
    if (item.viewed_at >= today) buckets.today.push(item);
    else if (item.viewed_at >= yesterday) buckets.yesterday.push(item);
    else buckets.earlier.push(item);
  }

  return [
    ["today", "今天"],
    ["yesterday", "昨天"],
    ["earlier", "更早"],
  ].flatMap(([key, label]) => {
    const group = buckets[key as HistoryGroup["key"]];
    return group.length
      ? [{ key: key as HistoryGroup["key"], label, items: group }]
      : [];
  });
}
