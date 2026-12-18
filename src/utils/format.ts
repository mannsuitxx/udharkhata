const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2
});

export function formatINR(amount: number): string {
  const absVal = Math.abs(Math.round(amount * 100) / 100);
  const formatted = inrFormatter.format(absVal);
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftDateString(daysDelta: number, base: Date = new Date()): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + daysDelta);
  return getTodayDateString(d);
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function daysBetween(fromDateStr: string, toDateStr: string): number {
  const from = parseLocalDate(fromDateStr);
  const to = parseLocalDate(toDateStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((to.getTime() - from.getTime()) / msPerDay);
}

export function formatDisplayDate(
  dateStr: string,
  lang: string,
  todayLabel: string,
  yesterdayLabel: string
): string {
  const today = getTodayDateString();
  const yesterday = shiftDateString(-1);
  if (dateStr === today) return todayLabel;
  if (dateStr === yesterday) return yesterdayLabel;

  const date = parseLocalDate(dateStr);
  const locale =
    lang === 'gu'
      ? 'gu-IN'
      : lang === 'hi'
        ? 'hi-IN'
        : lang === 'mr'
          ? 'mr-IN'
          : 'en-IN';
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(date);
  } catch {
    return dateStr;
  }
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC-4122 v4 UUID fallback for non-secure HTTP LAN testing
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
