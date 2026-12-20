// Turns a Tonight into the forecast line of the briefing. The words are in MENU.forecast
// (src/story/menu.ts); this only picks a template and fills in the blanks.
import { MENU } from "../story/menu";
import type { Tonight } from "./tonight.ts";

export interface ForecastLines {
  line: string; // the forecast line
  source: string | null; // the small source line, only for a real forecast
}

// Round to the nearest 10 m, so "143 m" doesn't pretend to be precise.
const metres = (m: number) => String(Math.max(10, Math.round(m / 10) * 10));

export function forecastLines(t: Tonight | null): ForecastLines {
  const F = MENU.forecast;
  if (!t || !t.live || !t.worst) return { line: F.fallback, source: null };
  if (t.worst.visibilityM >= F.clearFromM) return { line: F.clear, source: F.source };
  // The foggiest point, and the next foggiest one, in road order
  const others = t.points.filter((p) => p !== t.worst).sort((a, b) => a.visibilityM - b.visibilityM);
  const second = others[0] && others[0].visibilityM < F.clearFromM ? others[0] : null;
  const fill = (tpl: string, p: { place: string; visibilityM: number }) =>
    tpl.replace("{place}", p.place).replace("{m}", metres(p.visibilityM));
  if (!second) return { line: `${F.lead} ${fill(F.part, t.worst)}.`, source: F.source };
  const [a, b] = t.worst.km <= second.km ? [t.worst, second] : [second, t.worst];
  return { line: `${F.lead} ${fill(F.part, a)}, ${fill(F.part, b)}.`, source: F.source };
}
