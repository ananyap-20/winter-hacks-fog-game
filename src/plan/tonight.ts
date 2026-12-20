// Tonight's fog forecast for the Delhi to Karnal road, for the briefing.
//
// The numbers come from the backend (Open-Meteo, fetched by Lambda). `live` is true only when they are a
// real forecast, so the briefing can say "tonight" only when that's honest. The call never throws and
// never takes longer than the API client's own timeout: on any problem it answers with live: false.
import type { Corridor, PlanResponse, PlanSource } from "../../backend/types.ts";
import { api, type ApiClient } from "../api/index.ts";

export interface TonightPoint {
  place: string;
  visibilityM: number;
  km: number;
}

export interface Tonight {
  live: boolean; // true only for a real forecast (open-meteo or open-meteo-stale)
  worst: TonightPoint | null; // the foggiest point on the way. null when there is nothing to show
  points: TonightPoint[]; // in road order
  fetchedAtISO: string | null;
}

export const CORRIDOR_ID = "delhi-karnal";

const REAL_SOURCES: PlanSource[] = ["open-meteo", "open-meteo-stale"];

export const NOTHING: Tonight = { live: false, worst: null, points: [], fetchedAtISO: null };

// The name of the corridor point closest to a km mark.
function placeAt(km: number, corridor: Corridor | undefined): string | null {
  if (!corridor || corridor.points.length === 0) return null;
  let best = corridor.points[0];
  for (const p of corridor.points) if (Math.abs(p.km - km) < Math.abs(best.km - km)) best = p;
  return best.name.replace(/\s*\(.*\)$/, ""); // "Delhi (Azadpur)" -> "Delhi"
}

// Pure, so it can be tested without a network.
export function summariseTonight(plan: PlanResponse, corridor: Corridor | undefined, offline: boolean): Tonight {
  const live = !offline && REAL_SOURCES.includes(plan.source);
  const points: TonightPoint[] = [];
  for (const s of plan.segments) {
    const place = placeAt(s.km, corridor);
    if (!place || !Number.isFinite(s.visibilityM)) continue;
    if (points.some((p) => p.place === place)) continue; // two stretches near one town: keep the first
    points.push({ place, visibilityM: s.visibilityM, km: s.km });
  }
  if (points.length === 0) return { ...NOTHING };
  const worst = points.reduce((a, b) => (b.visibilityM < a.visibilityM ? b : a));
  return { live, worst, points, fetchedAtISO: live ? plan.forecastFetchedAtISO : null };
}

export async function getTonight(client: ApiClient = api, corridorId: string = CORRIDOR_ID): Promise<Tonight> {
  try {
    const [plan, corridors] = await Promise.all([
      client.postPlan({ corridor: corridorId }),
      client.getCorridors(),
    ]);
    const corridor = corridors.data.corridors.find((c) => c.id === corridorId);
    return summariseTonight(plan.data, corridor, plan.offline);
  } catch {
    return { ...NOTHING };
  }
}
