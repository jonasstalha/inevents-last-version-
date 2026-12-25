export const isMarketplaceCacheFresh = (
  cachedAt: number,
  now: number,
  ttlMs: number,
): boolean => {
  const age = now - cachedAt;
  return age >= 0 && age <= ttlMs;
};

export const shouldRevalidateMarketplaceCache = (
  isFresh: boolean,
  forceReload: boolean,
): boolean => forceReload || !isFresh;
