// Date helpers. All dates are plain YYYY-MM-DD strings, computed in UTC so results
// never shift with the machine's timezone.

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function daysBetween(fromIso: string, toIsoDate: string): number {
  return Math.round((toDate(toIsoDate).getTime() - toDate(fromIso).getTime()) / 86_400_000);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidIsoDate(iso: string): boolean {
  return ISO_DATE.test(iso) && toIso(toDate(iso)) === iso;
}
