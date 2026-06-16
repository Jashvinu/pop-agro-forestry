export interface MonthWindow {
  startDate: string;
  endDate: string;
}

export function monthRange(start: string, end: string): MonthWindow[] {
  const out: MonthWindow[] = [];
  const s = new Date(start);
  const e = new Date(end);
  const cursor = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1));
  while (cursor < e) {
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
    out.push({
      startDate: cursor.toISOString().slice(0, 10),
      endDate: next.toISOString().slice(0, 10),
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}

export function shiftMonths(date: string, months: number): string {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function thisMonthStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

export function lastCompleteMonthStart(now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 10);
}

export function nextMonthStart(monthStart: string): string {
  return shiftMonths(monthStart, 1);
}

