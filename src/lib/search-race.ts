export function nextSearchRequest(current: number): number {
  return current + 1;
}

export function isCurrentSearchRequest(request: number, current: number): boolean {
  return request === current;
}
