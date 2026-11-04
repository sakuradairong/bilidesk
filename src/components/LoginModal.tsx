import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { authQrPoll, authQrStart, toAppError } from "@/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuthStore } from "@/stores/auth";

type QrPhase = "waiting" | "scanned" | "confirmed" | "expired";

type Props = {
  open: boolean;
};

export function LoginModal({ open }: Props) {
  const [url, setUrl] = useState("");
  const [phase, setPhase] = useState<QrPhase>("waiting");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let timer: number | undefined;
    let inFlight = false;
    setPhase("waiting");
    setUrl("");
    setError("");
    (async () => {
      try {
        const start = await authQrStart();
        if (cancelled) return;
        setUrl(start.url);
        timer = window.setInterval(async () => {
          if (cancelled || inFlight) return;
          inFlight = true;
          try {
            const poll = await authQrPoll(start.qrcode_key);
            if (cancelled) return;
            if (poll.status === "scanned") setPhase("scanned");
            if (poll.status === "confirmed" && poll.profile) {
              setPhase("confirmed");
              if (timer) window.clearInterval(timer);
              useAuthStore.getState().setProfile(poll.profile);
              window.setTimeout(() => useAuthStore.getState().setLoginOpen(false), 700);
            }
            if (poll.status === "expired") {
              setPhase("expired");
              if (timer) window.clearInterval(timer);
            }
          } catch (err) {
            setError(toAppError(err).message);
          } finally {
            inFlight = false;
          }
        }, 1500);
      } catch (err) {
        setError(toAppError(err).message);
      }
    })();
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [open, attempt]);

  const label = {
    waiting: "请使用哔哩哔哩 App 扫码",
    scanned: "已扫描，请在手机上确认",
    confirmed: "登录成功",
    expired: "二维码已过期",
  }[phase];

  return (
    <Dialog open={open} onOpenChange={(next) => !next && useAuthStore.getState().setLoginOpen(false)}>
      <DialogContent className="login-dialog sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>扫码登录</DialogTitle>
          <DialogDescription>使用网页端登录态，不冒充官方客户端。</DialogDescription>
        </DialogHeader>
        <div className={`login-qr is-${phase}`}>
          {url && phase !== "expired" ? (
            <QRCodeSVG value={url} size={180} />
          ) : (
            <button type="button" onClick={() => setAttempt((current) => current + 1)}>
              重新获取
            </button>
          )}
          <p>{label}</p>
          {error ? <p className="login-error">{error}</p> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
