import { describe, expect, it } from "vitest";
import type { Corridor, PlanResponse } from "../../backend/types.ts";
import { SNAPSHOT_CORRIDORS, SNAPSHOT_PLAN } from "../api/snapshot.ts";
import type { ApiClient } from "../api/index.ts";
import { forecastLines } from "./briefing.ts";
import { getTonight, summariseTonight } from "./tonight.ts";

const corridor: Corridor = SNAPSHOT_CORRIDORS[0];
const plan = (source: PlanResponse["source"], vis: number[]): PlanResponse => ({
  ...SNAPSHOT_PLAN,
  source,
  forecastFetchedAtISO: source.startsWith("open-meteo") ? "2026-12-19T20:00:00Z" : null,
  segments: SNAPSHOT_PLAN.segments.map((s, i) => ({ ...s, visibilityM: vis[i] })),
});

describe("summariseTonight", () => {
  it("is live for a real forecast and finds the foggiest point", () => {
    const t = summariseTonight(plan("open-meteo", [400, 300, 200, 150, 90, 80]), corridor, false);
    expect(t.live).toBe(true);
    expect(t.worst).toMatchObject({ place: "Karnal", visibilityM: 80 });
    expect(t.points.map((p) => p.place)).toEqual(["Delhi", "Sonipat", "Gannaur", "Samalkha", "Panipat", "Karnal"]);
    expect(t.fetchedAtISO).toBe("2026-12-19T20:00:00Z");
  });
  it("counts a stale forecast as real", () => {
    expect(summariseTonight(plan("open-meteo-stale", [100, 100, 100, 100, 100, 100]), corridor, false).live).toBe(true);
  });
  it.each(["illustrative", "snapshot"] as const)("is not live for %s numbers", (source) => {
    expect(summariseTonight(plan(source, [60, 60, 60, 60, 60, 60]), corridor, false).live).toBe(false);
  });
  it("is not live when the client fell back, whatever the source says", () => {
    expect(summariseTonight(plan("open-meteo", [60, 60, 60, 60, 60, 60]), corridor, true).live).toBe(false);
  });
});

describe("getTonight", () => {
  it("never throws", async () => {
    const broken = { postPlan: () => Promise.reject(new Error("x")), getCorridors: () => Promise.reject(new Error("x")) };
    const t = await getTonight(broken as unknown as ApiClient);
    expect(t.live).toBe(false);
    expect(t.worst).toBeNull();
  });
});

describe("forecastLines", () => {
  const live = (vis: number[]) => summariseTonight(plan("open-meteo", vis), corridor, false);
  it("names the two foggiest places in road order", () => {
    expect(forecastLines(live([400, 300, 200, 150, 90, 80])).line).toBe(
      "Forecast tonight: visibility 90 m near Panipat, 80 m near Karnal.",
    );
    expect(forecastLines(live([400, 300, 200, 150, 90, 80])).source).toMatch(/Open-Meteo/);
  });
  it("says so on a clear night", () => {
    expect(forecastLines(live([10000, 10000, 9000, 10000, 10000, 10000])).line).toMatch(/^Clear tonight/);
  });
  it("does not call fallback numbers tonight's", () => {
    for (const t of [null, summariseTonight(plan("snapshot", [60, 60, 60, 60, 60, 60]), corridor, false)]) {
      const r = forecastLines(t);
      expect(r.line).toBe("A typical December night: visibility under 60 metres.");
      expect(r.source).toBeNull();
    }
  });
});
