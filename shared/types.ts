// The shapes our three parts agree on: the planner (Ishaan), the sim (Aryan) and the backend (Ananya).
// If you change one of these, tell the others. The API request and response shapes are not here yet:
// they wait until Ananya says what she needs.

// Same names as the stand-in in src/drive/plan.ts, so the sim can swap to these without changes.
export type RoadType = "highway" | "town" | "village";

// What the driver is in. The braking numbers are the same for all three for now (see stopping.ts).
export type VehicleClass = "car" | "truck" | "twoWheeler";

// "dry" uses the standard's friction value as printed (which is already a cautious design value).
// "wet" is that value cut by a fixed share, and it is illustrative, not from the standard.
export type RoadCondition = "dry" | "wet";

// Where a number comes from, for the fidelity ledger.
//   standard      from a published standard (IRC 66-1976, the 2018 MoRTH speed limits)
//   data          taken from a named dataset: a weather forecast, a map. Real, but only as good as its source
//   player        supplied by the player, e.g. their own reaction time
//   illustrative  our own simplification. Say so on screen
export type Provenance = "standard" | "data" | "player" | "illustrative";

// One line in the fidelity ledger: a thing the plan assumes, and how far to trust it.
export interface Assumption {
  id: string;
  text: string;
  provenance: Provenance;
}

// [latitude, longitude]
export type LatLon = [number, number];

// ---- Corridors: a baked route (data/corridors/) ----

// One stretch of a route with one kind of road.
export interface CorridorStretch {
  startKm: number; // km from the start of the route
  endKm: number;
  roadType: RoadType;
  start: LatLon;
  end: LatLon;
}

// A named city or town the route passes through, for "near Panipat" in words.
export interface CorridorPlace {
  name: string;
  km: number; // where along the route it is closest
}

export interface Corridor {
  id: string; // e.g. "delhi-karnal"
  name: string;
  lengthKm: number;
  source: string; // where the geometry came from, e.g. "OpenStreetMap contributors"
  places?: CorridorPlace[]; // sorted by km. Optional so older data still fits
  stretches: CorridorStretch[]; // sorted by startKm, no gaps
}

// ---- Forecast: what the weather source says (Ananya fetches it, the planner reads it) ----

// Forecast visibility at one place along the route and one time.
export interface ForecastSample {
  km: number; // where along the route
  timeISO: string; // the hour it is for
  visibilityM: number;
}

export interface Forecast {
  source: "open-meteo" | "snapshot" | "manual"; // snapshot = baked fallback, for when the API is down
  fetchedAtISO: string;
  samples: ForecastSample[];
}

// ---- Plan: the planner's answer (Ishaan produces it, Aryan's sim consumes it) ----

// What the planner is asked.
export interface PlanInput {
  corridor: Corridor;
  departureISO: string;
  vehicle: VehicleClass;
  reactionTimeS: number;
  roadCondition: RoadCondition;
  forecast: Forecast;
}

// One stretch of road, with the stopping check worked out for it.
export interface PlanSegment {
  km: number; // where this stretch starts, km from the start of the trip
  endKm: number;
  etaISO: string; // when the driver reaches it
  visibilityM: number; // forecast visibility, metres
  safeSpeedKmh: number; // fastest speed that still stops inside visibilityM
  // How much further than you can see it takes to stop, at limitKmh. Above 0 = can't stop in time.
  gapM: number;
  roadType: RoadType;
  // The official speed limit for this vehicle on this road type. gapM and stoppingM are worked out at it.
  limitKmh: number;
  stoppingM: number; // stopping distance at limitKmh
}

export interface Plan {
  corridor: string; // the corridor id
  departureISO: string;
  vehicle: VehicleClass;
  roadCondition: RoadCondition;
  reactionTimeS: number;
  forecastSource: Forecast["source"];
  segments: PlanSegment[]; // sorted by km
}

// ---- Run summary: what happened in a drive (Aryan produces it, Ananya stores it, the coach reads it) ----

// The moment the player had to stop for something.
export interface BrakeEvent {
  km: number; // where on the route it happened
  speedKmh: number; // how fast the player was going when the thing appeared
  visibilityM: number; // how far they could see then
  stoppedInTime: boolean;
  marginM: number; // metres left when they stopped. Negative = how far into it they went
}

export interface RunSummary {
  corridor: string;
  vehicle: VehicleClass;
  roadCondition: RoadCondition;
  guessM: number | null; // the player's guess of their stopping distance before driving. null = skipped
  actualStopM: number | null; // how far it really took them to stop. null = they never had to
  measuredReactionTimeS: number | null; // from the in-game reaction test. null = not taken
  speedSamples: { t: number; kmh: number }[]; // t in seconds since the drive started
  beamSeconds: { low: number; high: number }; // how long each beam was on
  phoneGlances: number;
  brakeEvent: BrakeEvent | null;
}
