import { useEffect, useMemo, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";

export function WindowTitleBar({
  children,
  leading,
  className = "",
}: {
  children?: React.ReactNode;
  leading?: React.ReactNode;
  className?: string;
}) {
  const appWindow = useMemo(() => (isTauri() ? getCurrentWindow() : null), []);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!appWindow) return;
    let unlisten: (() => void) | undefined;
    let mounted = true;
    const sync = async () => {
      const value = await appWindow.isMaximized();
      if (mounted) setMaximized(value);
    };
    void sync();
    void appWindow.onResized(() => void sync()).then((dispose) => {
      if (mounted) unlisten = dispose;
      else dispose();
    });
    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [appWindow]);

  const drag = (event: React.MouseEvent) => {
    if (event.button === 0 && event.detail === 1 && appWindow) {
      void appWindow.startDragging();
    }
  };
  const toggle = () => {
    if (!appWindow) return;
    void appWindow.toggleMaximize().then(async () => {
      setMaximized(await appWindow.isMaximized());
    });
  };
  const isDragTarget = (target: EventTarget) => {
    const element = target as Element;
    return !element.closest("button, a, input, textarea, select, [role='button'], [contenteditable]") &&
      !!element.closest("[data-tauri-drag-region]");
  };

  return (
    <header className={`window-titlebar ${className}`}>
      {leading ? <div className="window-titlebar-leading">{leading}</div> : <div
        className="window-titlebar-drag"
        data-tauri-drag-region
        onMouseDown={drag}
        onDoubleClick={toggle}
      >
        <img src="/bilidesk-icon.png" alt="" draggable={false} data-tauri-drag-region />
        <span data-tauri-drag-region>BiliDesk</span>
      </div>}
      <div
        className="window-titlebar-slot"
        onMouseDown={(event) => {
          if (isDragTarget(event.target)) drag(event);
        }}
        onDoubleClick={(event) => {
          if (isDragTarget(event.target)) toggle();
        }}
      >{children}</div>
      <div className="window-titlebar-controls" aria-label="窗口控制">
        <button type="button" aria-label="最小化" onClick={() => appWindow && void appWindow.minimize()}>
          <Minus aria-hidden="true" />
        </button>
        <button type="button" aria-label={maximized ? "还原" : "最大化"} onClick={toggle}>
          {maximized ? <Copy aria-hidden="true" /> : <Square aria-hidden="true" />}
        </button>
        <button type="button" className="is-close" aria-label="关闭" onClick={() => appWindow && void appWindow.close()}>
          <X aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
