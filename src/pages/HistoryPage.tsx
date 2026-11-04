import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { historyList, toAppError } from "@/api";
import { ErrorState } from "@/components/ErrorState";
import { EmptyState } from "@/components/EmptyState";
import { VideoCard } from "@/components/VideoCard";
import { groupHistory } from "@/lib/history-groups";
import { openWatch, routeSource } from "@/lib/watch";
import type { HistoryItem } from "@/types";

export function HistoryPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await historyList());
    } catch (err) {
      setError(toAppError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = groupHistory(items);
  return (
    <div className="page-stack">
      <header className="page-heading">
        <p className="page-eyebrow">HISTORY</p>
        <h1>历史</h1>
      </header>
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}
      {!loading && groups.length === 0 ? <EmptyState title="还没有观看记录" /> : null}
      {groups.map((group) => (
        <section key={group.key} className="history-group" aria-label={group.label}>
          <h2>{group.label}</h2>
          <div className="video-grid">
            {group.items.map((item) => (
              <VideoCard
                key={item.bvid}
                item={{ ...item, duration: 0, views: 0 }}
                onOpen={(bvid) => openWatch(navigate, bvid, routeSource(location))}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
