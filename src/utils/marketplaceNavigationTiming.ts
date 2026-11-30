let searchNavigationStartedAt: number | null = null;

export function markSearchNavigationStarted(): void {
  searchNavigationStartedAt = Date.now();
}

export function getSearchNavigationStartedAt(): number | null {
  return searchNavigationStartedAt;
}

export function clearSearchNavigationStartedAt(): void {
  searchNavigationStartedAt = null;
}
