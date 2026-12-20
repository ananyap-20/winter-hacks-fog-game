import { speedLimit } from "./limits";
import { maxSafeSpeedKmh, stoppingDistanceM } from "./stopping";
import type { Forecast, Plan, PlanInput, PlanSegment, RoadType } from "./types";

// The planner: a pure function from a route, a departure, a vehicle and a forecast to a Plan, and a
// search over departure times. No network, no clock: everything it needs comes in as arguments.
//
// For every stretch of road it asks one question: at the speed limit, could you stop within the distance
// you can see? (`gapM` above 0 means no.) It also gives the fastest speed at which you could.

export const MAX_SEGMENT_KM = 10; // a long stretch is cut into pieces this long, so the forecast can change along it
export const MIN_TRAVEL_KMH = 20; // for the arrival time, nobody is assumed to crawl slower than this
// A forecast hour counts as covering a time if it is within this of one of its samples.
export const COVERAGE_SLACK_MS = 90 * 60 * 1000;
export const DEFAULT_STEP_MIN = 30;
export const MAX_CANDIDATES = 200;

const HOUR_MS = 3600 * 1000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;

// Indian time, like the API: "2026-12-19T23:10:00+05:30".
export function toIstISO(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 19) + "+05:30";
}

function parseTime(iso: string, what: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new RangeError(`${what} is not a time: ${iso}`);
  return ms;
}

// ---- Reading the forecast ----

// The forecast visibility at a place and a time, and whether the forecast really covers that time.
// Between two times we draw a straight line, and between two places too. Outside the samples we use the
// nearest one, and say `covered: false` when it is more than COVERAGE_SLACK_MS away in time.
export function visibilityAt(forecast: Forecast, km: number, timeMs: number): { visibilityM: number; covered: boolean } {
  if (forecast.samples.length === 0) throw new RangeError("The forecast has no samples");
  const byPlace = new Map<number, { t: number; v: number }[]>();
  for (const s of forecast.samples) {
    const key = Math.round(s.km * 100) / 100;
    const list = byPlace.get(key) ?? [];
    list.push({ t: parseTime(s.timeISO, "A forecast time"), v: s.visibilityM });
    byPlace.set(key, list);
  }
  const places = [...byPlace.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([placeKm, list]) => {
      list.sort((a, b) => a.t - b.t);
      return { km: placeKm, ...atTime(list, timeMs) };
    });

  // Along the road
  if (km <= places[0].km) return { visibilityM: places[0].v, covered: places[0].covered };
  const last = places[places.length - 1];
  if (km >= last.km) return { visibilityM: last.v, covered: last.covered };
  let i = 1;
  while (places[i].km < km) i++;
  const a = places[i - 1];
  const b = places[i];
  const w = (km - a.km) / (b.km - a.km);
  return { visibilityM: a.v + (b.v - a.v) * w, covered: a.covered && b.covered };
}

function atTime(list: { t: number; v: number }[], timeMs: number): { v: number; covered: boolean } {
  const first = list[0];
  const last = list[list.length - 1];
  if (timeMs <= first.t) return { v: first.v, covered: first.t - timeMs <= COVERAGE_SLACK_MS };
  if (timeMs >= last.t) return { v: last.v, covered: timeMs - last.t <= COVERAGE_SLACK_MS };
  let i = 1;
  while (list[i].t < timeMs) i++;
  const a = list[i - 1];
  const b = list[i];
  const w = (timeMs - a.t) / (b.t - a.t);
  return { v: a.v + (b.v - a.v) * w, covered: true };
}

// ---- Building a plan ----

// How fast the driver is assumed to go, for the arrival time: the safe speed, but never above the limit
// and never below MIN_TRAVEL_KMH.
export function travelSpeedKmh(s: Pick<PlanSegment, "safeSpeedKmh" | "limitKmh">): number {
  return Math.max(MIN_TRAVEL_KMH, Math.min(s.limitKmh, s.safeSpeedKmh));
}

interface Built {
  plan: Plan;
  covered: boolean; // true if the forecast covered every stretch at the time the driver gets there
  arrivalMs: number;
}

function validate(input: PlanInput) {
  if (!Number.isFinite(input.reactionTimeS) || input.reactionTimeS < 0) {
    throw new RangeError(`Reaction time must be 0 or more, got ${input.reactionTimeS}`);
  }
  if (input.corridor.stretches.length === 0) throw new RangeError("The corridor has no stretches");
}

function build(input: PlanInput): Built {
  validate(input);
  const { corridor, vehicle, roadCondition, reactionTimeS, forecast } = input;
  const opts = { reactionTimeS, condition: roadCondition, vehicle };
  const departMs = parseTime(input.departureISO, "The departure");

  const segments: PlanSegment[] = [];
  let etaMs = departMs;
  let covered = true;

  for (const stretch of corridor.stretches) {
    const length = stretch.endKm - stretch.startKm;
    if (!(length > 0)) continue;
    const pieces = Math.max(1, Math.ceil(length / MAX_SEGMENT_KM));
    const pieceKm = length / pieces;
    const limit = speedLimit(vehicle, stretch.roadType).kmh;
    for (let p = 0; p < pieces; p++) {
      const km = stretch.startKm + p * pieceKm;
      const endKm = p === pieces - 1 ? stretch.endKm : km + pieceKm;
      // The foggiest of the start, middle and end of the piece, as the driver reaches it
      const seen = [km, (km + endKm) / 2, endKm].map((k) => visibilityAt(forecast, k, etaMs));
      const visibilityM = Math.max(1, Math.round(Math.min(...seen.map((s) => s.visibilityM))));
      if (seen.some((s) => !s.covered)) covered = false;

      const stoppingM = Math.round(stoppingDistanceM(limit, opts));
      const safeSpeedKmh = Math.floor(maxSafeSpeedKmh(visibilityM, opts));
      const seg: PlanSegment = {
        km: round1(km),
        endKm: round1(endKm),
        etaISO: toIstISO(etaMs),
        visibilityM,
        safeSpeedKmh,
        gapM: stoppingM - visibilityM,
        roadType: stretch.roadType,
        limitKmh: limit,
        stoppingM,
      };
      segments.push(seg);
      etaMs += ((endKm - km) / travelSpeedKmh(seg)) * HOUR_MS;
    }
  }

  const plan: Plan = {
    corridor: corridor.id,
    departureISO: toIstISO(departMs),
    vehicle,
    roadCondition,
    reactionTimeS,
    forecastSource: forecast.source,
    segments,
  };
  return { plan, covered, arrivalMs: etaMs };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildPlan(input: PlanInput): Plan {
  return build(input).plan;
}

// ---- Reading a plan ----

// A run of consecutive stretches where you can't stop at the limit within what you can see.
export interface ProblemStretch {
  startKm: number;
  endKm: number;
  etaISO: string; // when you reach its start
  minVisibilityM: number;
  safeSpeedKmh: number; // the lowest safe speed in it
  limitKmh: number; // the limit where it is worst
  roadType: RoadType; // the road type where it is worst
}

export interface PlanSummary {
  lengthKm: number;
  durationMin: number;
  arrivalISO: string;
  problemKm: number; // how many km you can't stop at the limit within what you see
  worstGapM: number; // the biggest gapM. 0 or less when there is no problem
  // The slowest and fastest speeds the plan asks for: the safe speed on each stretch, capped at its limit.
  slowestSafeKmh: number;
  fastestSafeKmh: number;
  problemStretches: ProblemStretch[];
}

export function summarisePlan(plan: Plan): PlanSummary {
  const segs = plan.segments;
  const lengthKm = segs.length ? segs[segs.length - 1].endKm : 0;
  let hours = 0;
  let problemKm = 0;
  let worstGapM = -Infinity;
  let slowest = Infinity;
  let fastest = 0;
  const stretches: ProblemStretch[] = [];
  let open: { stretch: ProblemStretch; worstGap: number } | null = null;

  for (const s of segs) {
    hours += (s.endKm - s.km) / travelSpeedKmh(s);
    const asked = Math.min(s.safeSpeedKmh, s.limitKmh);
    slowest = Math.min(slowest, asked);
    fastest = Math.max(fastest, asked);
    worstGapM = Math.max(worstGapM, s.gapM);
    if (s.gapM > 0) {
      problemKm += s.endKm - s.km;
      if (open && open.stretch.endKm === s.km) {
        const st = open.stretch;
        st.endKm = s.endKm;
        st.minVisibilityM = Math.min(st.minVisibilityM, s.visibilityM);
        st.safeSpeedKmh = Math.min(st.safeSpeedKmh, s.safeSpeedKmh);
        if (s.gapM > open.worstGap) {
          open.worstGap = s.gapM;
          st.limitKmh = s.limitKmh;
          st.roadType = s.roadType;
        }
      } else {
        open = {
          worstGap: s.gapM,
          stretch: {
            startKm: s.km,
            endKm: s.endKm,
            etaISO: s.etaISO,
            minVisibilityM: s.visibilityM,
            safeSpeedKmh: s.safeSpeedKmh,
            limitKmh: s.limitKmh,
            roadType: s.roadType,
          },
        };
        stretches.push(open.stretch);
      }
    }
  }
  const departMs = Date.parse(plan.departureISO);
  return {
    lengthKm: round1(lengthKm),
    durationMin: Math.round(hours * 60),
    arrivalISO: toIstISO(departMs + hours * HOUR_MS),
    problemKm: round1(problemKm),
    worstGapM: segs.length ? worstGapM : 0,
    slowestSafeKmh: segs.length ? slowest : 0,
    fastestSafeKmh: fastest,
    problemStretches: stretches,
  };
}

// ---- Searching departure times ----

export interface DepartureOption {
  departureISO: string;
  arrivalISO: string;
  durationMin: number;
  covered: boolean; // false when the forecast doesn't reach this far, so the numbers are a guess
  problemKm: number;
  worstGapM: number;
  slowestSafeKmh: number;
}

export interface DepartureWindow {
  startISO: string; // earliest departure in the window
  endISO: string; // latest departure in the window
  bestISO: string; // the single best departure in it
  problemKm: number; // at the best departure
  slowestSafeKmh: number; // at the best departure
}

export interface DepartureSearch {
  options: DepartureOption[]; // every candidate, in time order
  best: DepartureOption | null;
  window: DepartureWindow | null; // null when no candidate is covered by the forecast
}

export interface SearchRange {
  fromISO: string;
  toISO: string;
  stepMin?: number; // default 30
  // A departure joins the window if its problemKm is within this of the best. Default: 5% of the route.
  toleranceKm?: number;
}

export function searchDepartures(base: Omit<PlanInput, "departureISO">, range: SearchRange): DepartureSearch {
  const from = parseTime(range.fromISO, "The start of the range");
  const to = parseTime(range.toISO, "The end of the range");
  const step = (range.stepMin ?? DEFAULT_STEP_MIN) * 60 * 1000;
  if (!(step > 0)) throw new RangeError("The step must be more than 0 minutes");
  if (to < from) throw new RangeError("The range ends before it starts");
  if ((to - from) / step + 1 > MAX_CANDIDATES) throw new RangeError(`Too many departures: at most ${MAX_CANDIDATES}`);

  const options: DepartureOption[] = [];
  for (let t = from; t <= to; t += step) {
    const built = build({ ...base, departureISO: toIstISO(t) });
    const sum = summarisePlan(built.plan);
    options.push({
      departureISO: built.plan.departureISO,
      arrivalISO: sum.arrivalISO,
      durationMin: sum.durationMin,
      covered: built.covered,
      problemKm: sum.problemKm,
      worstGapM: sum.worstGapM,
      slowestSafeKmh: sum.slowestSafeKmh,
    });
  }

  // Best: fewest problem km, then the higher slowest-safe speed, then the earlier time
  let bestIdx = -1;
  options.forEach((o, i) => {
    if (!o.covered) return;
    if (bestIdx < 0) return void (bestIdx = i);
    const b = options[bestIdx];
    if (o.problemKm < b.problemKm || (o.problemKm === b.problemKm && o.slowestSafeKmh > b.slowestSafeKmh)) bestIdx = i;
  });
  if (bestIdx < 0) return { options, best: null, window: null };

  const best = options[bestIdx];
  const tol = range.toleranceKm ?? 0.05 * base.corridor.stretches.reduce((m, s) => Math.max(m, s.endKm), 0);
  const ok = (o: DepartureOption) => o.covered && o.problemKm <= best.problemKm + tol;
  let lo = bestIdx;
  let hi = bestIdx;
  while (lo > 0 && ok(options[lo - 1])) lo--;
  while (hi < options.length - 1 && ok(options[hi + 1])) hi++;
  return {
    options,
    best,
    window: {
      startISO: options[lo].departureISO,
      endISO: options[hi].departureISO,
      bestISO: best.departureISO,
      problemKm: best.problemKm,
      slowestSafeKmh: best.slowestSafeKmh,
    },
  };
}
