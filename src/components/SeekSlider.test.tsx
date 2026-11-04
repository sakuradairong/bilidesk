// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SeekSlider } from "./SeekSlider";
import { deferred } from "@/test/fixtures";

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("isolates drag from playback ticks and commits just once on release", async () => {
  const onCommit = vi.fn();
  const onError = vi.fn();
  const props = { max: 120, value: 10, label: "播放进度", onCommit, onError };
  const { rerender } = render(<SeekSlider {...props} />);
  const slider = screen.getByRole("slider") as HTMLInputElement;
  fireEvent.pointerDown(slider, { button: 0, pointerId: 1 });
  fireEvent.change(slider, { target: { value: "50" } });
  rerender(<SeekSlider {...props} value={11} />);
  expect(slider.value).toBe("50");
  fireEvent.change(slider, { target: { value: "70" } });
  expect(onCommit).not.toHaveBeenCalled();
  await act(async () => { fireEvent.pointerUp(slider); fireEvent.blur(slider); });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(70);
});

it("debounces repeated keyboard changes and flushes on key release", async () => {
  vi.useFakeTimers();
  const onCommit = vi.fn();
  render(<SeekSlider value={10} max={100} label="音量" step={1} onCommit={onCommit} onError={vi.fn()} />);
  const slider = screen.getByRole("slider");
  fireEvent.change(slider, { target: { value: "11" } });
  fireEvent.change(slider, { target: { value: "12" } });
  await act(async () => { vi.advanceTimersByTime(119); });
  expect(onCommit).not.toHaveBeenCalled();
  await act(async () => { fireEvent.keyUp(slider, { key: "ArrowRight" }); vi.advanceTimersByTime(200); });
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(12);
});

it("cancels a drag without seeking and drops queued work when the target unmounts", async () => {
  vi.useFakeTimers();
  const onCommit = vi.fn();
  const { unmount } = render(<SeekSlider value={10} max={120} label="进度" onCommit={onCommit} onError={vi.fn()} />);
  const slider = screen.getByRole("slider") as HTMLInputElement;
  fireEvent.pointerDown(slider, { button: 0 });
  fireEvent.change(slider, { target: { value: "50" } });
  fireEvent.pointerCancel(slider);
  expect(slider.value).toBe("10");
  fireEvent.change(slider, { target: { value: "60" } });
  unmount();
  await act(async () => { vi.runAllTimers(); });
  expect(onCommit).not.toHaveBeenCalled();
});

it("handles rejected seeks and does not erase a newer drag", async () => {
  const request = deferred<void>();
  const onError = vi.fn();
  render(<SeekSlider value={10} max={120} label="进度" onCommit={() => request.promise} onError={onError} />);
  const slider = screen.getByRole("slider") as HTMLInputElement;
  fireEvent.change(slider, { target: { value: "50" } });
  await act(async () => { fireEvent.keyUp(slider); });
  fireEvent.pointerDown(slider, { button: 0 });
  fireEvent.change(slider, { target: { value: "75" } });
  await act(async () => { request.reject(new Error("old seek")); });
  expect(slider.value).toBe("75");
  expect(onError).not.toHaveBeenCalled();
  fireEvent.pointerCancel(slider);
});

it("reports a current seek failure without an unhandled rejection", async () => {
  const onError = vi.fn();
  const error = new Error("seek failed");
  render(<SeekSlider value={10} max={120} label="进度" onCommit={async () => { throw error; }} onError={onError} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "20" } });
  await act(async () => { fireEvent.blur(screen.getByRole("slider")); });
  expect(onError).toHaveBeenCalledExactlyOnceWith(error);
});
