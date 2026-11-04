// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WindowTitleBar } from "./WindowTitleBar";

const native = vi.hoisted(() => ({
  startDragging: vi.fn(async () => {}),
  toggleMaximize: vi.fn(async () => {}),
  isMaximized: vi.fn(async () => false),
  onResized: vi.fn(async () => () => {}),
  minimize: vi.fn(async () => {}),
  close: vi.fn(async () => {}),
}));
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => native }));
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("drags and maximizes only from the title, never from nested controls", async () => {
  await act(async () => {
    render(<WindowTitleBar leading={<button>返回</button>}>
      <div data-tauri-drag-region>
        <span>标题拖拽区</span>
        <button>UP 主</button>
        <input aria-label="搜索" />
      </div>
    </WindowTitleBar>);
  });
  for (const element of [screen.getByRole("button", { name: "UP 主" }), screen.getByRole("button", { name: "返回" }), screen.getByRole("textbox")]) {
    fireEvent.mouseDown(element, { button: 0, detail: 1 });
    fireEvent.doubleClick(element);
  }
  expect(native.startDragging).not.toHaveBeenCalled();
  expect(native.toggleMaximize).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByText("标题拖拽区"), { button: 0, detail: 1 });
  expect(native.startDragging).toHaveBeenCalledOnce();
  await act(async () => { fireEvent.doubleClick(screen.getByText("标题拖拽区")); });
  expect(native.toggleMaximize).toHaveBeenCalledOnce();
});
