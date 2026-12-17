export interface MonthBucket {
  /** First day of the month, `YYYY-MM`. */
  key: string;
  count: number;
}

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** Start (UTC) of the oldest month in a window of `months` months ending with the month of `now`. */
export function trendStart(now: Date, months: number): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
}

/** Counts timestamps per calendar month (UTC), oldest first, including empty months. */
export function bucketByMonth(dates: Date[], now: Date, months: number): MonthBucket[] {
  const start = trendStart(now, months);
  const buckets = Array.from({ length: months }, (_, i) => ({
    key: monthKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))),
    count: 0,
  }));
  const byKey = new Map(buckets.map((b) => [b.key, b]));
  for (const d of dates) {
    const bucket = byKey.get(monthKey(d));
    if (bucket) bucket.count += 1;
  }
  return buckets;
}
