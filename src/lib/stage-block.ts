export const OFFSCREEN_STAGE = { x: -2400, y: 0, width: 16, height: 16 };

export type StageRect = { x: number; y: number; width: number; height: number };
export type StageBlock = "login" | "drawer" | "settings" | null;

export function stageIsBlocked(reason: StageBlock): boolean {
  return reason !== null;
}

export function stageBounds(rect: StageRect, reason: StageBlock): StageRect {
  return reason ? OFFSCREEN_STAGE : rect;
}
