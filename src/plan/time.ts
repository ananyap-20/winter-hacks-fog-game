// Plans carry Indian time as "2026-12-19T23:30:00+05:30", so the local clock is already in the string.

export const istClock = (iso: string): string => iso.slice(11, 16);
const istDate = (iso: string): string => iso.slice(0, 10);

// "today", "tomorrow", or the weekday, judged against another Indian-time ISO string.
export function istDayWord(iso: string, nowIso: string): string {
  const dayMs = (s: string) => Date.parse(istDate(s) + "T00:00:00Z");
  const diff = Math.round((dayMs(iso) - dayMs(nowIso)) / 86400000);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(dayMs(iso)).getUTCDay()];
}

export function clockWithDay(iso: string, nowIso: string): string {
  return `${istClock(iso)} ${istDayWord(iso, nowIso)}`;
}

export function duration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
