// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { SettingsPage } from "./SettingsPage";
import { useSettingsStore } from "@/stores/settings";

afterEach(cleanup);

it("applies font size, opacity and bold to the rendered preview immediately", () => {
  render(<SettingsPage />);
  const preview = screen.getByText(/弹幕预览/);
  act(() => useSettingsStore.setState({ danmakuFontSize: 56, danmakuOpacity: 0.5, danmakuBold: false }));
  expect(getComputedStyle(preview).fontSize).toBe("56px");
  expect(getComputedStyle(preview).opacity).toBe("0.5");
  expect(getComputedStyle(preview).fontWeight).toBe("400");
  act(() => useSettingsStore.setState({ danmakuFontSize: 36, danmakuOpacity: 1, danmakuBold: true }));
  expect(getComputedStyle(preview).fontSize).toBe("36px");
  expect(getComputedStyle(preview).opacity).toBe("1");
  expect(getComputedStyle(preview).fontWeight).toBe("700");
});
