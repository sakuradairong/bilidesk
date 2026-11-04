import { useLayoutEffect, type RefObject } from "react";
import { playerSetBounds } from "@/api";
import { stageBounds, type StageBlock, type StageRect } from "@/lib/stage-block";

export function useStageBounds(
  stageRef: RefObject<HTMLElement | null>,
  blocked: StageBlock,
) {
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let frame = 0;
    const publish = () => {
      const rect = el.getBoundingClientRect();
      const next: StageRect = {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      };
      if (!blocked && (next.width < 16 || next.height < 16)) return;
      void playerSetBounds(stageBounds(next, blocked));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(publish);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [blocked, stageRef]);
}
