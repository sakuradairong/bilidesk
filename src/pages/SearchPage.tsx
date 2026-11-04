import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { feedSearch, toAppError } from "@/api";
import { VideoGridPage } from "@/pages/VideoGridPage";
import { isCurrentSearchRequest, nextSearchRequest } from "@/lib/search-race";
import { openWatch, routeSource } from "@/lib/watch";
import type { VideoCard } from "@/types";

export function SearchPage() {
  const [params] = useSearchParams();
  const keyword = params.get("q")?.trim() || "";
  const navigate = useNavigate();
  const location = useLocation();
  const [items, setItems] = useState<VideoCard[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const requestRef = useRef(0);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const id = nextSearchRequest(requestRef.current);
    requestRef.current = id;
    setPage(1);
    setHasMore(false);
    if (!keyword) {
      setItems([]);
      setError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    void feedSearch(keyword, 1)
      .then((result) => {
        if (!isCurrentSearchRequest(id, requestRef.current)) return;
        setItems(result.items);
        setHasMore(result.items.length > 0);
      })
      .catch((err) => {
        if (!isCurrentSearchRequest(id, requestRef.current)) return;
        setError(toAppError(err).message);
      })
      .finally(() => {
        if (isCurrentSearchRequest(id, requestRef.current)) setLoading(false);
      });
  }, [keyword, reload]);

  async function loadMore() {
    const id = requestRef.current;
    const next = page + 1;
    setLoading(true);
    try {
      const result = await feedSearch(keyword, next);
      if (!isCurrentSearchRequest(id, requestRef.current)) return;
      setItems((current) => [...current, ...result.items]);
      setPage(next);
      setHasMore(result.items.length > 0);
    } catch (err) {
      if (!isCurrentSearchRequest(id, requestRef.current)) return;
      setError(toAppError(err).message);
    } finally {
      if (isCurrentSearchRequest(id, requestRef.current)) setLoading(false);
    }
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <p className="page-eyebrow">SEARCH</p>
        <h1>{keyword ? `“${keyword}”` : "搜索"}</h1>
      </header>
      <VideoGridPage
        items={items}
        loading={loading}
        error={error}
        onOpen={(bvid) => openWatch(navigate, bvid, routeSource(location))}
        onMore={keyword && hasMore ? () => void loadMore() : undefined}
        onRetry={() => setReload((current) => current + 1)}
        emptyTitle={keyword ? "没有找到相关视频" : "输入关键词搜索"}
      />
    </div>
  );
}
