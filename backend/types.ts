// The API's own types. RunSummary now comes from Ishaan's shared/types.ts (see below).
// STILL TEMPORARY: the Corridor and Plan types in this file are stand-ins. Swapping them for
// shared/types.ts means replacing backend/corridors.ts and backend/plan.ts too (see docs/ananya-status.md),
// because the shared shapes differ (a corridor has stretches and places, not points).
import type { RunSummary as SharedRunSummary } from "../shared/types.ts";

// ---- Copied from src/drive/plan.ts (stand-in) ----
export type RoadType = "highway" | "town" | "village";

export interface PlanSegment {
  km: number; // where this stretch starts, km from the start of the trip
  etaISO: string; // when the driver reaches it
  visibilityM: number; // forecast visibility, metres
  safeSpeedKmh: number; // fastest speed that still stops inside visibilityM
  gapM: number; // stopping distance minus visibility. Above 0 = can't stop in time
  roadType: RoadType;
}

export interface Plan {
  corridor: string;
  segments: PlanSegment[]; // sorted by km
}

// ---- API shapes (ours, until shared/types.ts has them) ----

export interface CorridorPoint {
  name: string;
  km: number;
  lat: number;
  lon: number;
  roadType: RoadType;
}

export interface Corridor {
  id: string;
  name: string;
  lengthKm: number;
  points: CorridorPoint[];
}

// Where a plan's visibility numbers came from.
//   open-meteo        a forecast fetched in the last 3 hours
//   open-meteo-stale  the fetch failed, so this is an older copy
//   illustrative      no forecast at all: made-up numbers, not real weather
//   snapshot          set by the browser client when the API can't be reached
export type PlanSource = "open-meteo" | "open-meteo-stale" | "illustrative" | "snapshot";

export interface PlanRequest {
  corridor: string;
  departISO?: string; // ISO 8601 with a time zone. Defaults to now.
}

export interface PlanResponse extends Plan {
  source: PlanSource;
  forecastFetchedAtISO: string | null; // null for illustrative and snapshot plans
}

export type DriveNumber = "first" | "second";

// What the sim sends at the end of a drive: the shared RunSummary (shared/types.ts), plus the two
// fields this API adds. Nothing in it identifies a person: no name, no id, no IP address.
//   drive            "first" or "second" drive of the same player, so the stats can compare them
//   fogLampSeconds   seconds the fog lamps were on (the shared type only has low and high beam)
export interface RunSummary extends SharedRunSummary {
  drive: DriveNumber;
  fogLampSeconds: number;
}

export interface RunStored {
  ok: true;
}

export interface DebriefResponse {
  source: "template" | "snapshot";
  lines: string[];
}

export interface DriveStats {
  runs: number;
  avgGuessErrorM: number | null; // null when there are fewer than 2 runs
}

export interface Stats {
  runs: number;
  label: string | null; // "1 run" when there is only one, otherwise null
  avgGuessErrorM: number | null; // null when there are fewer than 2 runs
  shareTooShort: number | null; // 0 to 1, null when there are fewer than 2 runs
  byDrive: { first: DriveStats; second: DriveStats };
}

export interface StatsResponse {
  stats: Stats | null; // null when nobody has played yet
}

export interface ErrorBody {
  error: string;
  message: string;
}
