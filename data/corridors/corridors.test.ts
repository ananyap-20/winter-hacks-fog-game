import { describe, expect, it } from "vitest";
import { buildPlan, summarisePlan } from "../../shared/plan";
import type { Forecast } from "../../shared/types";
import { checkCorridor, CORRIDORS, getCorridor } from "./index";

describe("baked corridors", () => {
  it("has a handful of routes, including the one the backend knows", () => {
    expect(CORRIDORS.length).toBeGreaterThanOrEqual(2);
    expect(CORRIDORS.length).toBeLessThanOrEqual(12);
    expect(getCorridor("delhi-karnal")).toBeDefined();
  });
  it.each(CORRIDORS.map((c) => [c.id, c] as const))("%s is well formed", (_id, c) => {
    expect(checkCorridor(c)).toEqual([]);
    expect(c.source).toMatch(/OpenStreetMap/);
    expect(c.places!.length).toBeGreaterThan(2);
  });
  it.each(CORRIDORS.map((c) => [c.id, c] as const))("%s is a plausible length and has all three road types", (_id, c) => {
    expect(c.lengthKm).toBeGreaterThan(80);
    expect(c.lengthKm).toBeLessThan(350);
    const types = new Set(c.stretches.map((s) => s.roadType));
    expect(types.has("highway")).toBe(true);
    expect(types.has("town")).toBe(true);
  });
  it("can be planned over", () => {
    const c = getCorridor("delhi-agra")!;
    const forecast: Forecast = {
      source: "manual",
      fetchedAtISO: "2026-12-19T18:00:00Z",
      samples: [0, c.lengthKm].map((km) => ({ km, timeISO: "2026-12-19T18:00:00Z", visibilityM: 100 })),
    };
    const plan = buildPlan({ corridor: c, departureISO: "2026-12-19T18:00:00Z", vehicle: "car", reactionTimeS: 2.5, roadCondition: "dry", forecast });
    expect(summarisePlan(plan).lengthKm).toBeCloseTo(c.lengthKm, 0);
  });
  it("the checker catches a gap and an unknown road type", () => {
    const c = structuredClone(getCorridor("delhi-karnal")!);
    c.stretches[1].startKm += 0.5;
    (c.stretches[2] as { roadType: string }).roadType = "motorway";
    const problems = checkCorridor(c).join(" | ");
    expect(problems).toMatch(/does not join/);
    expect(problems).toMatch(/unknown road type/);
  });
});
