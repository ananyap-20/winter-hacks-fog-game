// Gets a Forecast for a corridor, in three tries, and says which one worked:
//   1. "aws"          our backend (Ananya's), if it knows the corridor. Open-Meteo data, cached 3 hours.
//   2. "open-meteo"   Open-Meteo directly from the browser. Real data, same source, no backend needed.
//   3. "illustrative" made-up numbers, thickest around dawn, labelled so nothing can mistake them for weather.
// It never throws.
import type { Corridor as ApiCorridor } from "../../backend/types.ts";
import type { Corridor, Forecast, ForecastSample } from "../../shared/types";
import { api, type ApiClient } from "../api/index.ts";

export type ForecastVia = "aws" | "open-meteo" | "illustrative";

export interface ForecastResult {
  forecast: Forecast;
  via: ForecastVia;
}

export interface ForecastDeps {
  client?: ApiClient;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export const HOURS_AHEAD = 36;
export const DEPARTURE_STEP_H = 2; // how far apart the backend is asked about departures
export const DEPARTURES_ASKED = 7;
const HOUR_MS = 3600 * 1000;

// ---- Points along a corridor ----

export function latLonAt(corridor: Corridor, km: number): [number, number] {
  const stretches = corridor.stretches;
  const s = stretches.find((x) => km >= x.startKm && km <= x.endKm) ?? stretches[stretches.length - 1];
  const w = s.endKm > s.startKm ? Math.min(1, Math.max(0, (km - s.startKm) / (s.endKm - s.startKm))) : 0;
  return [s.start[0] + (s.end[0] - s.start[0]) * w, s.start[1] + (s.end[1] - s.start[1]) * w];
}

// About one point every 20 km, at least 4 and at most 12, evenly spaced from start to end.
export function samplePoints(corridor: Corridor): { km: number; lat: number; lon: number }[] {
  const n = Math.min(12, Math.max(4, Math.round(corridor.lengthKm / 20) + 1));
  return Array.from({ length: n }, (_, i) => {
    const km = Math.round(((corridor.lengthKm * i) / (n - 1)) * 10) / 10;
    const [lat, lon] = latLonAt(corridor, km);
    return { km, lat, lon };
  });
}

// ---- 1. The backend ----

const bareName = (s: string) => s.replace(/\s*\(.*\)$/, "").trim().toLowerCase();

// The backend measures km along its own rough route. Put its numbers on ours: by town name when we have the
// town, otherwise by the ratio of the two route lengths.
function kmMapper(mine: Corridor, theirs: ApiCorridor): (km: number) => number {
  const byName = new Map((mine.places ?? []).map((p) => [bareName(p.name), p.km]));
  const pts = new Map(theirs.points.map((p) => [p.km, byName.get(bareName(p.name))]));
  const ratio = mine.lengthKm / theirs.lengthKm;
  return (km) => pts.get(km) ?? Math.round(km * ratio * 10) / 10;
}

async function fromBackend(corridor: Corridor, client: ApiClient, nowMs: number): Promise<Forecast | null> {
  const list = await client.getCorridors();
  if (list.offline) return null;
  const theirs = list.data.corridors.find((c) => c.id === corridor.id);
  if (!theirs) return null;
  const toKm = kmMapper(corridor, theirs);

  const starts = Array.from({ length: DEPARTURES_ASKED }, (_, i) => nowMs + i * DEPARTURE_STEP_H * HOUR_MS);
  const plans = await Promise.all(
    starts.map((t) => client.postPlan({ corridor: corridor.id, departISO: new Date(t).toISOString() })),
  );
  const samples: ForecastSample[] = [];
  let fetchedAtISO: string | null = null;
  for (const p of plans) {
    if (p.offline || (p.data.source !== "open-meteo" && p.data.source !== "open-meteo-stale")) continue;
    fetchedAtISO ??= p.data.forecastFetchedAtISO;
    for (const s of p.data.segments) {
      samples.push({ km: toKm(s.km), timeISO: new Date(s.etaISO).toISOString(), visibilityM: s.visibilityM });
    }
  }
  if (samples.length < 2) return null;
  return { source: "open-meteo", fetchedAtISO: fetchedAtISO ?? new Date(nowMs).toISOString(), samples };
}

// ---- 2. Open-Meteo directly ----

export function openMeteoUrl(points: { lat: number; lon: number }[]): string {
  const lat = points.map((p) => p.lat.toFixed(3)).join(",");
  const lon = points.map((p) => p.lon.toFixed(3)).join(",");
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=visibility&timeformat=unixtime&forecast_days=3`;
}

// Open-Meteo answers one object for one point and an array of them for several.
export function parseOpenMeteo(
  body: unknown,
  points: { km: number }[],
  nowMs: number,
): ForecastSample[] {
  const list = Array.isArray(body) ? body : [body];
  const samples: ForecastSample[] = [];
  list.forEach((entry, i) => {
    const hourly = (entry as { hourly?: { time?: unknown; visibility?: unknown } } | null)?.hourly;
    const times = hourly?.time;
    const vis = hourly?.visibility;
    if (!Array.isArray(times) || !Array.isArray(vis) || !points[i]) return;
    times.forEach((t, j) => {
      const v = vis[j];
      const ms = typeof t === "number" ? t * 1000 : NaN;
      if (typeof v !== "number" || !Number.isFinite(ms)) return;
      if (ms < nowMs - 2 * HOUR_MS || ms > nowMs + HOURS_AHEAD * HOUR_MS) return;
      samples.push({ km: points[i].km, timeISO: new Date(ms).toISOString(), visibilityM: Math.max(1, v) });
    });
  });
  return samples;
}

async function fromOpenMeteo(corridor: Corridor, deps: ForecastDeps, nowMs: number): Promise<Forecast | null> {
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const points = samplePoints(corridor);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 6000);
  try {
    const res = await doFetch(openMeteoUrl(points), { signal: controller.signal });
    if (!res.ok) return null;
    const samples = parseOpenMeteo(await res.json(), points, nowMs);
    if (samples.length < points.length * 2) return null;
    return { source: "open-meteo", fetchedAtISO: new Date(nowMs).toISOString(), samples };
  } finally {
    clearTimeout(timer);
  }
}

// ---- 3. Made up ----

// Fog is thickest around 5 in the morning Indian time and thins by the afternoon. Made up, and labelled so.
export function illustrativeForecast(corridor: Corridor, nowMs: number): Forecast {
  const start = Math.floor(nowMs / HOUR_MS) * HOUR_MS - HOUR_MS;
  const points = samplePoints(corridor);
  const samples: ForecastSample[] = [];
  for (let h = 0; h <= HOURS_AHEAD; h++) {
    const t = start + h * HOUR_MS;
    const istHour = (((t / HOUR_MS + 5.5) % 24) + 24) % 24;
    const depth = 0.5 + 0.5 * Math.cos((2 * Math.PI * (istHour - 5)) / 24); // 1 at 05:00, 0 at 17:00
    for (const p of points) {
      const along = p.km / corridor.lengthKm;
      const patch = 0.7 + 0.6 * Math.sin(Math.PI * along); // thicker in the middle of the route
      const visibilityM = Math.round((40 + 3500 * (1 - depth) ** 2) / patch);
      samples.push({ km: p.km, timeISO: new Date(t).toISOString(), visibilityM });
    }
  }
  return { source: "snapshot", fetchedAtISO: new Date(nowMs).toISOString(), samples };
}

// ---- All three ----

export async function loadForecast(corridor: Corridor, nowMs: number, deps: ForecastDeps = {}): Promise<ForecastResult> {
  try {
    const f = await fromBackend(corridor, deps.client ?? api, nowMs);
    if (f) return { forecast: f, via: "aws" };
  } catch {
    // fall through to the next source
  }
  try {
    const f = await fromOpenMeteo(corridor, deps, nowMs);
    if (f) return { forecast: f, via: "open-meteo" };
  } catch {
    // fall through to the last resort
  }
  return { forecast: illustrativeForecast(corridor, nowMs), via: "illustrative" };
}
