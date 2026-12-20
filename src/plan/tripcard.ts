// The trip card: the answer the planner gives. Pure: data in, words out. The words are in words.ts.
import type { DepartureSearch, PlanSummary, ProblemStretch } from "../../shared/plan";
import type { Corridor } from "../../shared/types";
import { clockWithDay, duration } from "./time";
import { fill, WORDS } from "./words";

export interface TripCard {
  window: string;
  windowKind: "clear" | "problem" | "none";
  speed: string;
  arrival: string;
  problems: string[]; // one line per stretch to slow down for, most severe first, at most MAX_PROBLEMS
  moreProblems: string | null;
  caveat: string;
}

export const MAX_PROBLEMS = 5;
const NEAR_KM = 8; // a town counts as "near" a stretch if it is this close to its middle

export function whereIs(corridor: Corridor, startKm: number, endKm: number): string {
  const a = Math.round(startKm);
  const b = Math.round(endKm);
  const mid = (startKm + endKm) / 2;
  let best: { name: string; d: number } | null = null;
  for (const p of corridor.places ?? []) {
    const d = Math.abs(p.km - mid);
    if (!best || d < best.d) best = { name: p.name, d };
  }
  const C = WORDS.card;
  return best && best.d <= NEAR_KM ? fill(C.near, { place: best.name, a, b }) : fill(C.kmOnly, { a, b });
}

function problemLine(corridor: Corridor, s: ProblemStretch, stoppingAtLimitM: number): string {
  return fill(WORDS.card.problem, {
    where: capital(whereIs(corridor, s.startKm, s.endKm)),
    vis: s.minVisibilityM,
    limit: s.limitKmh,
    stop: stoppingAtLimitM,
    safe: s.safeSpeedKmh,
  });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildTripCard(args: {
  corridor: Corridor;
  summary: PlanSummary;
  search: DepartureSearch;
  nowISO: string; // Indian time, for "today" and "tomorrow"
  // The stopping distance at each problem stretch's limit, so the line can say it. Keyed by startKm.
  stoppingAtLimitM: (s: ProblemStretch) => number;
}): TripCard {
  const { corridor, summary, search, nowISO } = args;
  const C = WORDS.card;

  let window: string;
  let windowKind: TripCard["windowKind"];
  if (!search.window) {
    window = C.windowNone;
    windowKind = "none";
  } else {
    const w = search.window;
    const when = fill(C.windowFound, {
      start: clockWithDay(w.startISO, nowISO),
      end: clockWithDay(w.endISO, nowISO),
      best: clockWithDay(w.bestISO, nowISO),
    });
    if (w.problemKm === 0) {
      window = `${when} ${C.windowClear}`;
      windowKind = "clear";
    } else {
      window = `${when} ${fill(C.windowProblem, { km: Math.round(w.problemKm) })}`;
      windowKind = "problem";
    }
  }

  const speed = fill(summary.problemKm === 0 ? C.speedClear : C.speed, {
    slow: summary.slowestSafeKmh,
    fast: summary.fastestSafeKmh,
  });
  const arrival = fill(C.arrival, {
    duration: duration(summary.durationMin),
    arrive: clockWithDay(summary.arrivalISO, nowISO),
  });

  // Worst first: the lowest safe speed, then the thinnest fog
  const ranked = [...summary.problemStretches].sort(
    (a, b) => a.safeSpeedKmh - b.safeSpeedKmh || a.minVisibilityM - b.minVisibilityM,
  );
  const shown = ranked.slice(0, MAX_PROBLEMS).sort((a, b) => a.startKm - b.startKm);
  const problems = shown.map((s) => problemLine(corridor, s, args.stoppingAtLimitM(s)));
  const rest = ranked.length - shown.length;

  return {
    window,
    windowKind,
    speed,
    arrival,
    problems,
    moreProblems: rest > 0 ? fill(C.more, { n: rest }) : null,
    caveat: C.caveat,
  };
}
