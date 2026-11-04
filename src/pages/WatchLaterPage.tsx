import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toAppError, watchlaterClear, watchlaterList } from "@/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LoginRequired } from "@/components/LoginRequired";
import { VideoGridPage } from "@/pages/VideoGridPage";
import { openWatch, routeSource } from "@/lib/watch";
import { useAuthStore } from "@/stores/auth";
import type { VideoCard, WatchLaterItem } from "@/types";

export function WatchLaterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const canLoad = useAuthStore((state) => state.authReady && !!state.profile);
  const account = useAuthStore((state) => state.profile?.mid);
  const [items, setItems] = useState<VideoCard[]>([]);
  const [raw, setRaw] = useState<WatchLaterItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const clearInFlight = useRef(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++request.current;
    setLoading(true);
    setError("");
    try {
      const list = await watchlaterList();
      if (ticket !== request.current) return;
      setRaw(list);
      setItems(list.map((item) => ({ ...item, views: 0 })));
    } catch (err) {
      if (ticket === request.current) setError(toAppError(err).message);
    } finally {
      if (ticket === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setItems([]);
    setRaw([]);
    setConfirmOpen(false);
    setClearing(false);
    clearInFlight.current = false;
    if (canLoad) void load();
    return () => { request.current += 1; };
  }, [canLoad, account, load]);

  async function clearAll() {
    if (!canLoad || !confirmOpen || clearInFlight.current) return;
    clearInFlight.current = true;
    setClearing(true);
    setError("");
    const ticket = ++request.current;
    try {
      await watchlaterClear();
      if (ticket !== request.current) return;
      setItems([]);
      setRaw([]);
      setConfirmOpen(false);
    } catch (err) {
      if (ticket === request.current) setError(toAppError(err).message);
    } finally {
      if (ticket === request.current) {
        clearInFlight.current = false;
        setClearing(false);
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            稍后再看
          </h1>
          <p className="text-sm text-muted-foreground">
            {canLoad && raw.length > 0 ? `共 ${raw.length} 个稿件` : "云端稍后再看列表"}
          </p>
        </div>
        {canLoad && raw.length > 0 ? (
          <Button variant="outline" disabled={loading || clearing} onClick={() => { setError(""); setConfirmOpen(true); }}>
            清空
          </Button>
        ) : null}
      </div>
      <LoginRequired description="登录后可查看和管理云端稍后再看列表">
        <VideoGridPage
          items={items}
          progresses={Object.fromEntries(raw.map((item) => [item.bvid, item.progress]))}
          loading={loading}
          error={error}
          onOpen={(bvid) =>
            openWatch(navigate, bvid, routeSource(location))
          }
          onRetry={() => void load()}
          emptyTitle="稍后再看是空的"
          emptyDescription="播放页点「稍后再看」按钮即可添加"
        />
      </LoginRequired>
      <Dialog open={confirmOpen} onOpenChange={(open) => { if (!clearInFlight.current) setConfirmOpen(open); }}>
        <DialogContent showCloseButton={!clearing}>
          <DialogHeader>
            <DialogTitle>清空稍后再看？</DialogTitle>
            <DialogDescription>将移除云端列表中的全部 {raw.length} 个稿件，此操作无法撤销。</DialogDescription>
          </DialogHeader>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" disabled={clearing} onClick={() => setConfirmOpen(false)}>取消</Button>
            <Button variant="destructive" disabled={clearing} onClick={() => void clearAll()}>
              {clearing ? "正在清空…" : "确认清空"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
