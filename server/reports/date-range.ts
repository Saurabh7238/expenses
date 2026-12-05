export type ReportDateRange = {
  year: number | null;
  start: Date;
  endExclusive: Date;
  startDate: string;
  endDate: string;
};

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return null;
  return date;
}

export function getReportDateRange(searchParams: URLSearchParams) {
  const startValue = searchParams.get("startDate");
  const endValue = searchParams.get("endDate");
  if (startValue !== null || endValue !== null) {
    if (startValue === null || endValue === null) return null;
    const start = parseDate(startValue);
    const end = parseDate(endValue);
    if (!start || !end || end < start) return null;
    const endExclusive = new Date(end);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    if (endExclusive.getTime() - start.getTime() > 366 * 24 * 60 * 60 * 1000) return null;
    return {
      year: null,
      start,
      endExclusive,
      startDate: startValue,
      endDate: endValue,
    } satisfies ReportDateRange;
  }

  const requestedYear = searchParams.get("year");
  const year = requestedYear === null ? new Date().getUTCFullYear() : Number(requestedYear);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  return {
    year,
    start: new Date(Date.UTC(year, 0, 1)),
    endExclusive: new Date(Date.UTC(year + 1, 0, 1)),
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
  } satisfies ReportDateRange;
}
