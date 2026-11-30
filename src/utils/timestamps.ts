export function timestampToMillis(value: unknown): number | null {
  if (value instanceof Date) {
    const millis = value.getTime();
    return Number.isFinite(millis) ? millis : null;
  }

  if (typeof value === 'number') {
    const millis = Math.abs(value) < 100_000_000_000 ? value * 1000 : value;
    return Number.isFinite(millis) ? millis : null;
  }

  if (typeof value === 'string') {
    const numericValue = value.trim() !== '' ? Number(value) : Number.NaN;
    if (Number.isFinite(numericValue)) return timestampToMillis(numericValue);
    const millis = Date.parse(value);
    return Number.isFinite(millis) ? millis : null;
  }

  if (value && typeof value === 'object') {
    const timestamp = value as {
      toDate?: () => Date;
      seconds?: number;
      _seconds?: number;
      nanoseconds?: number;
      _nanoseconds?: number;
    };

    if (typeof timestamp.toDate === 'function') {
      return timestampToMillis(timestamp.toDate());
    }

    const seconds = timestamp.seconds ?? timestamp._seconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      const nanoseconds = timestamp.nanoseconds ?? timestamp._nanoseconds ?? 0;
      return seconds * 1000 + (Number.isFinite(nanoseconds) ? nanoseconds / 1_000_000 : 0);
    }
  }

  return null;
}

export function normalizeTimestamp(value: unknown): string {
  const millis = timestampToMillis(value);
  return new Date(millis ?? 0).toISOString();
}

export function sortByCreatedAtDescending<T extends { createdAt?: unknown; id?: string }>(
  items: T[],
): T[] {
  return [...items].sort((first, second) => {
    const firstMillis = timestampToMillis(first.createdAt);
    const secondMillis = timestampToMillis(second.createdAt);

    if (firstMillis === null && secondMillis !== null) return 1;
    if (firstMillis !== null && secondMillis === null) return -1;
    if (firstMillis !== null && secondMillis !== null && firstMillis !== secondMillis) {
      return secondMillis - firstMillis;
    }

    return (second.id ?? '').localeCompare(first.id ?? '');
  });
}

export function sortCompletedOrders<
  T extends { id?: string; status: string; createdAt?: unknown; completedAt?: unknown },
>(orders: T[]): T[] {
  return orders
    .filter((order) => order.status === 'completed')
    .sort((first, second) => {
      const firstMillis = timestampToMillis(first.completedAt) ?? timestampToMillis(first.createdAt);
      const secondMillis = timestampToMillis(second.completedAt) ?? timestampToMillis(second.createdAt);

      if (firstMillis === null && secondMillis !== null) return 1;
      if (firstMillis !== null && secondMillis === null) return -1;
      if (firstMillis !== null && secondMillis !== null && firstMillis !== secondMillis) {
        return secondMillis - firstMillis;
      }

      return (second.id ?? '').localeCompare(first.id ?? '');
    });
}
