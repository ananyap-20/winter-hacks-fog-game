import { describe, expect, it, vi } from "vitest";
import { CORRIDORS, getCorridor } from "../../data/corridors";
import { buildPlan, searchDepartures, summarisePlan, toIstISO } from "../../shared/plan";
import { stoppingDistanceM } from "../../shared/stopping";
import type { Forecast } from "../../shared/types";
import { createApiClient } from "../api/client.ts";
import { SNAPSHOT_CORRIDORS } from "../api/snapshot.ts";
import { illustrativeForecast, loadForecast, openMeteoUrl, parseOpenMeteo, samplePoints } from "./forecast";
import { buildLedger, countByProvenance } from "./ledger";
import { loadSession, parseGuess, parseReaction, saveSession, SESSION_KEY, type PlanSession } from "./session";
import { istClock, istDayWord, duration } from "./time";
import { buildTripCard, whereIs } from "./tripcard";
import { fill, WORDS } from "./words";

const karnal = getCorridor("delhi-karnal")!;
const NOW = Date.parse("2026-12-19T18:00:00Z"); // 23:30 IST

describe("time helpers", () => {
  it("reads the Indian clock out of the ISO string", () => {
    expect(istClock("2026-12-19T23:30:00+05:30")).toBe("23:30");
    expect(istDayWord("2026-12-20T02:00:00+05:30", "2026-12-19T23:30:00+05:30")).toBe("tomorrow");
    expect(istDayWord("2026-12-19T23:50:00+05:30", "2026-12-19T23:30:00+05:30")).toBe("today");
    expect(istDayWord("2026-12-22T02:00:00+05:30", "2026-12-19T23:30:00+05:30")).toBe("Tue");
    expect(duration(75)).toBe("1 h 15 min");
    expect(duration(120)).toBe("2 h");
    expect(duration(45)).toBe("45 min");
  });
});

describe("words", () => {
  it("fills blanks and leaves unknown ones visible", () => {
    expect(fill("a {x} b {y}", { x: 1 })).toBe("a 1 b {y}");
  });
});

describe("session", () => {
  const s: PlanSession = {
    version: 1, corridor: "delhi-karnal", departureISO: "2026-12-19T23:30:00+05:30", vehicle: "car",
    roadCondition: "dry", reactionTimeS: 2.5, guessSpeedKmh: 80, guessM: 120, calculatedM: 107,
  };
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("round trips", () => {
    const store = memory();
    saveSession(s, store);
    expect(loadSession(store)).toEqual(s);
  });
  it("ignores junk and survives a blocked store", () => {
    const store = memory();
    store.setItem(SESSION_KEY, "not json");
    expect(loadSession(store)).toBeNull();
    store.setItem(SESSION_KEY, JSON.stringify({ version: 2 }));
    expect(loadSession(store)).toBeNull();
    const blocked = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    expect(() => saveSession(s, blocked)).not.toThrow();
    expect(loadSession(blocked)).toBeNull();
  });
  it("parses guesses and reaction times", () => {
    expect(parseGuess("150")).toBe(150);
    expect(parseGuess(" 150 m ")).toBe(150);
    expect(parseGuess("150.4")).toBe(150);
    for (const bad of ["", "abc", "0", "501", "-5", "1e3", "150 km"]) expect(parseGuess(bad)).toBeNull();
    expect(parseReaction("2.5")).toBe(2.5);
    for (const bad of ["", "0.1", "9", "x"]) expect(parseReaction(bad)).toBeNull();
  });
});

describe("forecast", () => {
  it("picks sample points from start to end", () => {
    const pts = samplePoints(karnal);
    expect(pts[0].km).toBe(0);
    expect(pts.at(-1)!.km).toBe(karnal.lengthKm);
    expect(pts.length).toBeGreaterThanOrEqual(4);
    expect(pts.length).toBeLessThanOrEqual(12);
    for (const p of pts) {
      expect(p.lat).toBeGreaterThan(28);
      expect(p.lat).toBeLessThan(30);
    }
  });
  it("builds an Open-Meteo URL with one pair per point", () => {
    const url = openMeteoUrl([{ lat: 28.7, lon: 77.1 }, { lat: 29.6, lon: 76.9 }]);
    expect(url).toContain("latitude=28.700,29.600");
    expect(url).toContain("longitude=77.100,76.900");
    expect(url).toContain("hourly=visibility");
  });
  it("parses one object and an array, and drops old and far-off hours", () => {
    const t = NOW / 1000;
    const body = { hourly: { time: [t - 10 * 3600, t, t + 3600], visibility: [500, 300, null] } };
    const one = parseOpenMeteo(body, [{ km: 0 }], NOW);
    expect(one).toEqual([{ km: 0, timeISO: new Date(NOW).toISOString(), visibilityM: 300 }]);
    const many = parseOpenMeteo([body, body], [{ km: 0 }, { km: 50 }], NOW);
    expect(many.map((s) => s.km)).toEqual([0, 50]);
    expect(parseOpenMeteo({ nonsense: true }, [{ km: 0 }], NOW)).toEqual([]);
  });
  it("makes illustrative numbers that are plausible and labelled snapshot", () => {
    const f = illustrativeForecast(karnal, NOW);
    expect(f.source).toBe("snapshot");
    for (const s of f.samples) {
      expect(s.visibilityM).toBeGreaterThanOrEqual(1);
      expect(s.visibilityM).toBeLessThan(10000);
    }
    const dawn = f.samples.filter((s) => new Date(s.timeISO).getUTCHours() === 23 && s.km > 30 && s.km < 90); // 04:30-05:30 IST
    const afternoon = f.samples.filter((s) => new Date(s.timeISO).getUTCHours() === 10 && s.km > 30 && s.km < 90); // ~16:00 IST
    expect(Math.min(...dawn.map((s) => s.visibilityM))).toBeLessThan(Math.min(...afternoon.map((s) => s.visibilityM)));
  });
  it("falls back to Open-Meteo, then to made-up numbers, and never throws", async () => {
    const offline = createApiClient({ baseUrl: "" }); // no backend
    const pts = samplePoints(karnal);
    const body = pts.map(() => ({
      hourly: { time: Array.from({ length: 12 }, (_, i) => NOW / 1000 + i * 3600), visibility: Array(12).fill(200) },
    }));
    const good = vi.fn(async () => new Response(JSON.stringify(body)));
    const a = await loadForecast(karnal, NOW, { client: offline, fetch: good as unknown as typeof fetch });
    expect(a.via).toBe("open-meteo");
    expect(a.forecast.source).toBe("open-meteo");

    const bad = vi.fn(async () => { throw new TypeError("network"); });
    const b = await loadForecast(karnal, NOW, { client: offline, fetch: bad as unknown as typeof fetch });
    expect(b.via).toBe("illustrative");
    expect(b.forecast.source).toBe("snapshot");

    const notOk = vi.fn(async () => new Response("no", { status: 500 }));
    expect((await loadForecast(karnal, NOW, { client: offline, fetch: notOk as unknown as typeof fetch })).via).toBe("illustrative");
  });
  it("uses the backend when it knows the corridor and answers with a real forecast", async () => {
    const fake = (url: string, init?: RequestInit) => {
      if (url.endsWith("/corridors")) {
        return Response.json({ corridors: SNAPSHOT_CORRIDORS });
      }
      const req = JSON.parse(String(init?.body));
      const t0 = Date.parse(req.departISO);
      return Response.json({
        corridor: "delhi-karnal",
        source: "open-meteo",
        forecastFetchedAtISO: "2026-12-19T12:00:00.000Z",
        segments: [0, 44, 56, 75, 90, 110].map((km, i) => ({
          km, etaISO: toIstISO(t0 + i * 600000), visibilityM: 150, safeSpeedKmh: 60, gapM: 10, roadType: "highway",
        })),
      });
    };
    const client = createApiClient({ baseUrl: "https://x.test", fetch: (async (u: string, i?: RequestInit) => fake(u, i)) as unknown as typeof fetch });
    const r = await loadForecast(karnal, NOW, { client });
    expect(r.via).toBe("aws");
    expect(r.forecast.fetchedAtISO).toBe("2026-12-19T12:00:00.000Z");
    expect(r.forecast.samples.length).toBe(7 * 6);
    // Panipat is km 90 for the backend and km ~80 on our route: matched by name
    const kms = new Set(r.forecast.samples.map((s) => s.km));
    expect(kms.has(80)).toBe(true);
    expect(kms.has(90)).toBe(false);
  });
});

describe("trip card and ledger", () => {
  const forecast: Forecast = illustrativeForecast(karnal, NOW);
  const input = { corridor: karnal, vehicle: "car" as const, reactionTimeS: 2.5, roadCondition: "dry" as const, forecast };
  const nowISO = toIstISO(NOW);
  const search = searchDepartures(input, { fromISO: nowISO, toISO: toIstISO(NOW + 12 * 3600e3) });
  const plan = buildPlan({ ...input, departureISO: nowISO });
  const summary = summarisePlan(plan);
  const card = buildTripCard({ corridor: karnal, summary, search, nowISO, stoppingAtLimitM: (s) => Math.round(stoppingDistanceM(s.limitKmh)) });

  it("says where a stretch is, by town when one is near", () => {
    expect(whereIs(karnal, 76, 84)).toBe("near Panipat, km 76 to 84");
    expect(whereIs(karnal, 1, 5)).toBe("km 1 to 5");
  });
  it("writes a window, a speed range, an arrival and problem lines with no blanks left", () => {
    for (const text of [card.window, card.speed, card.arrival, ...card.problems]) expect(text).not.toMatch(/\{\w+\}/);
    expect(card.problems.length).toBeLessThanOrEqual(5);
    expect(card.caveat).toMatch(/not a prediction/);
  });
  it("gives a window of the right kind", () => {
    expect(["clear", "problem"]).toContain(card.windowKind);
    expect(card.window).toMatch(/Leave between/);
  });
  it("says there is no window when the forecast doesn't reach", () => {
    const none = searchDepartures(input, { fromISO: toIstISO(NOW + 200 * 3600e3), toISO: toIstISO(NOW + 201 * 3600e3) });
    const c = buildTripCard({ corridor: karnal, summary, search: none, nowISO, stoppingAtLimitM: () => 0 });
    expect(c.windowKind).toBe("none");
  });
  it("never uses the words safe-to-drive or claims fewer accidents", () => {
    // The disclaimer itself says "does not ... reduce accidents", so leave that one line out
    const { notClaims, ...ledger } = WORDS.ledger;
    expect(notClaims).toMatch(/does not predict/);
    const all = JSON.stringify({ ...WORDS, ledger }).toLowerCase();
    expect(all).not.toMatch(/reduces? accidents|prevent|guarantee|you will be safe/);
  });
  it("the ledger marks made-up forecasts and non-car limits as illustrative, and names its sources", () => {
    const rows = buildLedger(plan, "illustrative");
    expect(rows.find((r) => r.id === "forecast")!.provenance).toBe("illustrative");
    const real = buildLedger(plan, "aws");
    expect(real.find((r) => r.id === "forecast")!.provenance).toBe("data");
    const truck = buildLedger({ ...plan, vehicle: "truck" }, "aws");
    expect(truck.find((r) => r.id === "limits")!.provenance).toBe("illustrative");
    expect(truck.some((r) => r.id === "vehicle")).toBe(true);
    const counts = countByProvenance(real);
    expect(counts.standard).toBeGreaterThan(0);
    expect(counts.illustrative).toBeGreaterThan(0);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(real.length);
  });
  it("covers every baked corridor", () => {
    for (const c of CORRIDORS) {
      const f = illustrativeForecast(c, NOW);
      const s = searchDepartures({ ...input, corridor: c, forecast: f }, { fromISO: nowISO, toISO: toIstISO(NOW + 6 * 3600e3) });
      expect(s.options.length).toBe(13);
    }
  });
});
