export function isHotkeyIgnored(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag)) return true;
  if (el.closest('[contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"], [role="textbox"], [role="slider"], button')) return true;
  if (el.getAttribute("role") === "slider") return true;
  return false;
}
