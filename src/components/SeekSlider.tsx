import { useEffect, useRef, useState } from "react";

type SeekSliderProps = {
  value: number;
  max: number;
  step?: number;
  label: string;
  className?: string;
  onCommit: (value: number) => void | Promise<void>;
  onError: (error: unknown) => void;
};

/** Playback ticks cannot overwrite a drag. Pointer release commits once;
 * keyboard/accessibility changes are debounced and flushed on keyup/blur. */
export function SeekSlider({ value, max, step = 0.1, label, className = "", onCommit, onError }: SeekSliderProps) {
  const [draft, setDraft] = useState<number | null>(null);
  const draftRef = useRef<number | null>(null);
  const dragging = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revision = useRef(0);
  const alive = useRef(true);
  const limit = Number.isFinite(max) ? Math.max(0, max) : 0;
  const clamp = (number: number) => Math.max(0, Math.min(Number.isFinite(number) ? number : 0, limit));

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      revision.current += 1;
    };
  }, []);

  function preview(next: number) {
    revision.current += 1;
    draftRef.current = clamp(next);
    setDraft(draftRef.current);
  }

  function commit() {
    clearTimeout(timer.current);
    const next = draftRef.current;
    if (next === null) return;
    draftRef.current = null;
    const ticket = revision.current;
    void Promise.resolve().then(() => {
      if (alive.current && ticket === revision.current) return onCommit(clamp(next));
    }).catch((error: unknown) => {
      if (alive.current && ticket === revision.current) onError(error);
    }).finally(() => {
      if (alive.current && ticket === revision.current) setDraft(null);
    });
  }

  return (
    <input
      className={`seek-slider ${className}`}
      type="range"
      role="slider"
      min={0}
      max={Math.max(limit, 1)}
      step={step}
      value={clamp(draft ?? value)}
      disabled={limit <= 0}
      aria-label={label}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        dragging.current = true;
        clearTimeout(timer.current);
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onChange={(event) => {
        preview(Number(event.target.value));
        clearTimeout(timer.current);
        if (!dragging.current) timer.current = setTimeout(commit, 120);
      }}
      onPointerUp={() => { dragging.current = false; commit(); }}
      onPointerCancel={() => {
        dragging.current = false;
        revision.current += 1;
        draftRef.current = null;
        clearTimeout(timer.current);
        setDraft(null);
      }}
      onLostPointerCapture={() => {
        if (dragging.current) { dragging.current = false; commit(); }
      }}
      onKeyUp={commit}
      onBlur={() => { dragging.current = false; commit(); }}
    />
  );
}
