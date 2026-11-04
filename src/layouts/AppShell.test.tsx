// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./AppShell";
import { useAuthStore } from "@/stores/auth";

vi.mock("@/components/WindowTitleBar", () => ({ WindowTitleBar: ({ children }: { children: React.ReactNode }) => <header>{children}</header> }));
beforeEach(() => useAuthStore.setState({ profile: null, refresh: vi.fn(async () => {}) }));
afterEach(cleanup);

function setup() {
  render(<MemoryRouter><Routes><Route element={<AppShell />}><Route index element={
    <div>
      <input aria-label="评论" /><textarea aria-label="多行评论" />
      <div contentEditable suppressContentEditableWarning data-testid="editor"><span data-testid="editable-child">内容</span></div>
    </div>
  } /></Route></Routes></MemoryRouter>);
  return screen.getByRole("textbox", { name: "搜索视频" });
}

describe("search shortcuts", () => {
  it.each(["评论", "多行评论"])("does not steal slash from %s", (name) => {
    const search = setup();
    const input = screen.getByRole("textbox", { name });
    input.focus();
    expect(fireEvent.keyDown(input, { key: "/" })).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(document.activeElement).not.toBe(search);
  });

  it("ignores editable descendants, IME and modal focus", () => {
    const search = setup();
    const editor = screen.getByTestId("editor");
    editor.focus();
    fireEvent.keyDown(screen.getByTestId("editable-child"), { key: "/" });
    expect(document.activeElement).toBe(editor);
    fireEvent.keyDown(document.body, { key: "/", isComposing: true });
    expect(document.activeElement).not.toBe(search);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    fireEvent.keyDown(editor, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(editor);
    dialog.remove();
  });

  it("focuses search explicitly and clears it on Escape", () => {
    const search = setup() as HTMLInputElement;
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "query" } });
    fireEvent.keyDown(search, { key: "Escape" });
    expect(search.value).toBe("");
    expect(document.activeElement).not.toBe(search);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "评论" }), { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(search);
  });
});
