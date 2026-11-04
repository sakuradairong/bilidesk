const THEATER_KEY = "bilidesk.ui.playerTheater";

export function readTheaterMode(): boolean {
  if (typeof localStorage === "undefined") return false;
  return localStorage.getItem(THEATER_KEY) === "true";
}

export function writeTheaterMode(enabled: boolean) {
  localStorage.setItem(THEATER_KEY, enabled ? "true" : "false");
}
