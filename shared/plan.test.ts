import { describe, expect, it } from "vitest";
import { speedLimit } from "./limits";
import { buildPlan, searchDepartures, summarisePlan, toIstISO, travelSpeedKmh, visibilityAt } from "./plan";
import { maxSafeSpeedKmh, stoppingDistanceM } from "./stopping";
import type { Corridor, Forecast, PlanInput } from "./types";

// A 60 km test route: 20 km of town, 30 km of highway, 10 km of village
const corridor: Corridor = {
  id: "test",
  name: "Test route",
  lengthKm: 60,
  source: "test",
  stretches: [
    { startKm: 0, endKm: 20, roadType: "town", start: [0, 0], end: [0, 0] },
    { startKm: 20, endKm: 50, roadType: "highway", start: [0, 0], end: [0, 0] },
    { startKm: 50, endKm: 60, roadType: "village", start: [0, 0], end: [0, 0] },
  ],
};

const T0 = Date.parse("2026-12-19T18:00:00Z"); // 23:30 in India
const hour = (h: number) => new Date(T0 + h * 3600 * 1000).toISOString();

// The same visibility everywhere, every hour for 12 hours
function flat(visibilityM: number): Forecast {
  const samples = [];
  for (const km of [0, 30, 60]) for (let h = 0; h <= 12; h++) samples.push({ km, timeISO: hour(h), visibilityM });
  return { source: "manual", fetchedAtISO: hour(0), samples };
}

const base = (forecast: Forecast, over: Partial<PlanInput> = {}): PlanInput => ({
  corridor,
  departureISO: hour(0),
  vehicle: "car",
  reactionTimeS: 2.5,
  roadCondition: "dry",
  forecast,
  ...over,
});

describe("visibilityAt", () => {
  const f: Forecast = {
    source: "manual",
    fetchedAtISO: hour(0),
    samples: [
      { km: 0, timeISO: hour(0), visibilityM: 100 },
      { km: 0, timeISO: hour(2), visibilityM: 300 },
      { km: 40, timeISO: hour(0), visibilityM: 500 },
      { km: 40, timeISO: hour(2), visibilityM: 500 },
    ],
  };
  const at = (km: number, h: number) => visibilityAt(f, km, T0 + h * 3600 * 1000);
  it("hits the samples exactly", () => {
    expect(at(0, 0)).toEqual({ visibilityM: 100, covered: true });
    expect(at(40, 2).visibilityM).toBe(500);
  });
  it("draws a straight line between times and between places", () => {
    expect(at(0, 1).visibilityM).toBe(200);
    expect(at(20, 0).visibilityM).toBe(300);
  });
  it("uses the nearest place beyond the ends", () => {
    expect(at(-5, 0).visibilityM).toBe(100);
    expect(at(90, 0).visibilityM).toBe(500);
  });
  it("says when the forecast does not reach that time", () => {
    expect(at(0, 3).covered).toBe(true); // an hour past the last sample is within the slack
    expect(at(0, 4).covered).toBe(false);
    expect(at(0, -3).covered).toBe(false);
    expect(at(0, 4).visibilityM).toBe(300); // still gives the nearest value
  });
  it("refuses an empty forecast", () => {
    expect(() => visibilityAt({ ...f, samples: [] }, 0, T0)).toThrow(RangeError);
  });
});

describe("buildPlan", () => {
  const plan = buildPlan(base(flat(60)));
  it("covers the route with no gaps, in order", () => {
    expect(plan.segments[0].km).toBe(0);
    expect(plan.segments.at(-1)!.endKm).toBe(60);
    for (let i = 1; i < plan.segments.length; i++) expect(plan.segments[i].km).toBe(plan.segments[i - 1].endKm);
  });
  it("cuts long stretches into pieces of at most 10 km", () => {
    for (const s of plan.segments) expect(s.endKm - s.km).toBeLessThanOrEqual(10.05);
    expect(plan.segments.length).toBe(2 + 3 + 1);
  });
  it("takes the limit from the vehicle and the road type", () => {
    expect(plan.segments[0].limitKmh).toBe(speedLimit("car", "town").kmh);
    expect(plan.segments[3].limitKmh).toBe(speedLimit("car", "highway").kmh);
    expect(plan.segments.at(-1)!.limitKmh).toBe(speedLimit("car", "village").kmh);
  });
  it("works the stopping check out at the limit", () => {
    const s = plan.segments[3];
    expect(s.stoppingM).toBe(Math.round(stoppingDistanceM(s.limitKmh, { reactionTimeS: 2.5 })));
    expect(s.gapM).toBe(s.stoppingM - s.visibilityM);
    expect(s.gapM).toBeGreaterThan(0); // 100 km/h can't stop inside 60 m
  });
  it("gives a safe speed that really does stop inside the visibility, and one more km/h does not", () => {
    for (const s of plan.segments) {
      expect(stoppingDistanceM(s.safeSpeedKmh, { reactionTimeS: 2.5 })).toBeLessThanOrEqual(s.visibilityM);
      expect(stoppingDistanceM(s.safeSpeedKmh + 1, { reactionTimeS: 2.5 })).toBeGreaterThan(s.visibilityM);
    }
  });
  it("has a negative gap when it is clear", () => {
    const clear = buildPlan(base(flat(10000)));
    for (const s of clear.segments) expect(s.gapM).toBeLessThan(0);
  });
  it("makes the ETAs rise and puts the first at the departure", () => {
    expect(plan.segments[0].etaISO).toBe(toIstISO(T0));
    for (let i = 1; i < plan.segments.length; i++) {
      expect(Date.parse(plan.segments[i].etaISO)).toBeGreaterThan(Date.parse(plan.segments[i - 1].etaISO));
    }
  });
  it("writes Indian time", () => {
    expect(plan.departureISO).toBe("2026-12-19T23:30:00+05:30");
  });
  it("a longer reaction time and a wet road both lower the safe speed", () => {
    const f = flat(120);
    const normal = buildPlan(base(f)).segments[3].safeSpeedKmh;
    expect(buildPlan(base(f, { reactionTimeS: 3.5 })).segments[3].safeSpeedKmh).toBeLessThan(normal);
    expect(buildPlan(base(f, { roadCondition: "wet" })).segments[3].safeSpeedKmh).toBeLessThan(normal);
  });
  it("uses the foggiest visibility in a stretch", () => {
    const f = flat(500);
    f.samples = f.samples.map((s) => (s.km === 30 ? { ...s, visibilityM: 40 } : s));
    const p = buildPlan(base(f));
    const around30 = p.segments.find((s) => s.km <= 30 && s.endKm >= 30)!;
    expect(around30.visibilityM).toBeLessThanOrEqual(40);
  });
  it("records the vehicle, condition, reaction time and forecast source", () => {
    const p = buildPlan(base(flat(100), { vehicle: "truck", roadCondition: "wet", reactionTimeS: 3 }));
    expect(p).toMatchObject({ corridor: "test", vehicle: "truck", roadCondition: "wet", reactionTimeS: 3, forecastSource: "manual" });
  });
  it("rejects bad input", () => {
    expect(() => buildPlan(base(flat(100), { reactionTimeS: -1 }))).toThrow(RangeError);
    expect(() => buildPlan(base(flat(100), { departureISO: "soon" }))).toThrow(RangeError);
    expect(() => buildPlan(base(flat(100), { corridor: { ...corridor, stretches: [] } }))).toThrow(RangeError);
  });
});

describe("summarisePlan", () => {
  it("finds the problem stretches and joins neighbours", () => {
    const f = flat(5000);
    // Fog from km 25 to 45 only
    f.samples = f.samples.map((s) => (s.km === 30 ? { ...s, visibilityM: 50 } : s));
    const sum = summarisePlan(buildPlan(base(f)));
    expect(sum.problemStretches.length).toBe(1);
    const st = sum.problemStretches[0];
    expect(st.minVisibilityM).toBeLessThanOrEqual(50);
    expect(st.startKm).toBeGreaterThan(0);
    expect(sum.problemKm).toBeGreaterThan(0);
    expect(sum.worstGapM).toBeGreaterThan(0);
  });
  it("has no problems on a clear night", () => {
    const sum = summarisePlan(buildPlan(base(flat(10000))));
    expect(sum.problemStretches).toEqual([]);
    expect(sum.problemKm).toBe(0);
    expect(sum.worstGapM).toBeLessThan(0);
    // The asked-for speeds are the limits, the same as the limits themselves
    expect(sum.fastestSafeKmh).toBe(100);
    expect(sum.slowestSafeKmh).toBe(50);
  });
  it("gives a duration and arrival that agree with the speeds", () => {
    const plan = buildPlan(base(flat(10000)));
    const sum = summarisePlan(plan);
    const expected = plan.segments.reduce((h, s) => h + (s.endKm - s.km) / travelSpeedKmh(s), 0) * 60;
    expect(sum.durationMin).toBe(Math.round(expected));
    expect(sum.lengthKm).toBe(60);
    expect(Date.parse(sum.arrivalISO) - Date.parse(plan.departureISO)).toBeCloseTo(expected * 60000, -4);
  });
  it("the slowest safe speed is what the foggiest stretch needs", () => {
    const sum = summarisePlan(buildPlan(base(flat(60))));
    expect(sum.slowestSafeKmh).toBe(Math.floor(maxSafeSpeedKmh(60, { reactionTimeS: 2.5 })));
  });
});

describe("searchDepartures", () => {
  // Thick fog at first, clearing at hour 4
  function clearing(): Forecast {
    const samples = [];
    for (const km of [0, 30, 60]) {
      for (let h = 0; h <= 12; h++) samples.push({ km, timeISO: hour(h), visibilityM: h < 4 ? 40 : 10000 });
    }
    return { source: "manual", fetchedAtISO: hour(0), samples };
  }
  const { departureISO: _unused, ...noDeparture } = base(clearing());

  it("recommends leaving after the fog clears", () => {
    const r = searchDepartures(noDeparture, { fromISO: hour(0), toISO: hour(6), stepMin: 60 });
    expect(r.options.length).toBe(7);
    expect(r.options[0].problemKm).toBeGreaterThan(r.options[6].problemKm);
    expect(r.window).not.toBeNull();
    expect(Date.parse(r.window!.bestISO)).toBeGreaterThanOrEqual(T0 + 3 * 3600 * 1000);
    expect(r.window!.problemKm).toBe(0);
  });
  it("makes the window a run of consecutive departures", () => {
    const r = searchDepartures(noDeparture, { fromISO: hour(0), toISO: hour(8), stepMin: 60 });
    const w = r.window!;
    const inside = r.options.filter((o) => o.departureISO >= w.startISO && o.departureISO <= w.endISO);
    expect(inside.every((o) => o.problemKm <= w.problemKm + 3)).toBe(true);
    expect(Date.parse(w.startISO)).toBeLessThanOrEqual(Date.parse(w.bestISO));
    expect(Date.parse(w.endISO)).toBeGreaterThanOrEqual(Date.parse(w.bestISO));
  });
  it("does not recommend departures the forecast does not cover", () => {
    const r = searchDepartures(noDeparture, { fromISO: hour(20), toISO: hour(22), stepMin: 60 });
    expect(r.options.every((o) => !o.covered)).toBe(true);
    expect(r.best).toBeNull();
    expect(r.window).toBeNull();
  });
  it("prefers the earlier time when two are equally good", () => {
    const r = searchDepartures({ ...noDeparture, forecast: flat(10000) }, { fromISO: hour(0), toISO: hour(3), stepMin: 60 });
    expect(r.best!.departureISO).toBe(r.options[0].departureISO);
  });
  it("rejects silly ranges", () => {
    expect(() => searchDepartures(noDeparture, { fromISO: hour(2), toISO: hour(1) })).toThrow(RangeError);
    expect(() => searchDepartures(noDeparture, { fromISO: hour(0), toISO: hour(1), stepMin: 0 })).toThrow(RangeError);
    expect(() => searchDepartures(noDeparture, { fromISO: hour(0), toISO: hour(2000), stepMin: 1 })).toThrow(RangeError);
  });
});
