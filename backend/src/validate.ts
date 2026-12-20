// Hand-written validation. Every check rejects with a plain message saying what to fix.
import type { PlanRequest, RunSummary } from "../types.ts";
import { getCorridor } from "../corridors.ts";
import { badRequest } from "./http.ts";

export const LIMITS = {
  stopM: { min: 1, max: 500 },
  speedKmh: { min: 0, max: 200 },
  visibilityM: { min: 1, max: 50000 },
  phoneGlances: { min: 0, max: 100 },
  speedSamples: 600,
  beamS: { min: 0, max: 86400 }, // a day of seconds. Nobody drives that long, it's just a sanity cap
  reactionS: { min: 0, max: 10 },
  sampleT: { min: 0, max: 86400 },
  eventKm: { min: 0, max: 5000 },
  marginM: { min: -5000, max: 5000 },
} as const;

type Obj = Record<string, unknown>;

function noExtraKeys(obj: Obj, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) throw badRequest(`${where}: unknown field "${key.slice(0, 40)}".`);
  }
}

function isNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function numberIn(v: unknown, name: string, min: number, max: number, whole = false): number {
  if (!isNumber(v) || v < min || v > max || (whole && !Number.isInteger(v))) {
    throw badRequest(`${name} must be ${whole ? "a whole number" : "a number"} from ${min} to ${max}.`);
  }
  return v;
}

function plainObject(v: unknown, name: string): Obj {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw badRequest(`${name} must be an object.`);
  return v as Obj;
}

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export function validatePlanRequest(input: Obj): PlanRequest {
  noExtraKeys(input, ["corridor", "departISO"], "plan");
  const corridor = knownCorridor(input["corridor"]);
  const out: PlanRequest = { corridor };
  if (input["departISO"] !== undefined) {
    const d = input["departISO"];
    if (typeof d !== "string" || d.length > 40 || !ISO_WITH_ZONE.test(d) || Number.isNaN(Date.parse(d))) {
      throw badRequest("departISO must be an ISO 8601 time with a zone, like 2026-12-19T23:10:00+05:30.");
    }
    out.departISO = d;
  }
  return out;
}

export function knownCorridor(v: unknown): string {
  if (typeof v !== "string" || !getCorridor(v)) throw badRequest("Unknown corridor.");
  return v;
}

const RUN_KEYS = [
  "corridor",
  "vehicle",
  "roadCondition",
  "guessM",
  "actualStopM",
  "measuredReactionTimeS",
  "speedSamples",
  "beamSeconds",
  "phoneGlances",
  "brakeEvent",
  "drive",
  "fogLampSeconds",
] as const;

const VEHICLES = ["car", "truck", "twoWheeler"] as const;
const ROAD_CONDITIONS = ["dry", "wet"] as const;

function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T {
  if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) {
    throw badRequest(`${name} must be one of: ${allowed.join(", ")}.`);
  }
  return v as T;
}

// A number, or null when the player skipped it (no guess) or it never happened (no stop).
function numberOrNull(v: unknown, name: string, min: number, max: number): number | null {
  return v === null ? null : numberIn(v, name, min, max);
}

function validateBrakeEvent(v: unknown): RunSummary["brakeEvent"] {
  if (v === null) return null;
  const e = plainObject(v, "brakeEvent");
  const keys = ["km", "speedKmh", "visibilityM", "stoppedInTime", "marginM"] as const;
  noExtraKeys(e, keys, "brakeEvent");
  for (const key of keys) {
    if (!Object.hasOwn(e, key)) throw badRequest(`brakeEvent: "${key}" is missing.`);
  }
  if (typeof e["stoppedInTime"] !== "boolean") throw badRequest("brakeEvent.stoppedInTime must be true or false.");
  return {
    km: numberIn(e["km"], "brakeEvent.km", LIMITS.eventKm.min, LIMITS.eventKm.max),
    speedKmh: numberIn(e["speedKmh"], "brakeEvent.speedKmh", LIMITS.speedKmh.min, LIMITS.speedKmh.max),
    visibilityM: numberIn(e["visibilityM"], "brakeEvent.visibilityM", LIMITS.visibilityM.min, LIMITS.visibilityM.max),
    stoppedInTime: e["stoppedInTime"],
    marginM: numberIn(e["marginM"], "brakeEvent.marginM", LIMITS.marginM.min, LIMITS.marginM.max),
  };
}

// The shape is the shared RunSummary (shared/types.ts) plus `drive` and `fogLampSeconds`.
// Unknown fields are refused, so nothing that identifies a person can be stored by accident.
export function validateRunSummary(input: Obj): RunSummary {
  noExtraKeys(input, RUN_KEYS, "run");
  for (const key of RUN_KEYS) {
    if (!Object.hasOwn(input, key)) throw badRequest(`run: "${key}" is missing.`);
  }

  const corridor = knownCorridor(input["corridor"]);
  const vehicle = oneOf(input["vehicle"], VEHICLES, "vehicle");
  const roadCondition = oneOf(input["roadCondition"], ROAD_CONDITIONS, "roadCondition");
  const drive = input["drive"];
  if (drive !== "first" && drive !== "second") throw badRequest('drive must be "first" or "second".');

  const beamIn = plainObject(input["beamSeconds"], "beamSeconds");
  noExtraKeys(beamIn, ["low", "high"], "beamSeconds");
  const { min: bMin, max: bMax } = LIMITS.beamS;
  const beamSeconds = {
    low: numberIn(beamIn["low"], "beamSeconds.low", bMin, bMax),
    high: numberIn(beamIn["high"], "beamSeconds.high", bMin, bMax),
  };

  const samples = input["speedSamples"];
  if (!Array.isArray(samples)) throw badRequest("speedSamples must be a list of { t, kmh }.");
  if (samples.length > LIMITS.speedSamples) {
    throw badRequest(`speedSamples can have at most ${LIMITS.speedSamples} values.`);
  }
  const speedSamples = samples.map((item, i) => {
    const sample = plainObject(item, `speedSamples[${i}]`);
    noExtraKeys(sample, ["t", "kmh"], `speedSamples[${i}]`);
    return {
      t: numberIn(sample["t"], `speedSamples[${i}].t`, LIMITS.sampleT.min, LIMITS.sampleT.max),
      kmh: numberIn(sample["kmh"], `speedSamples[${i}].kmh`, LIMITS.speedKmh.min, LIMITS.speedKmh.max),
    };
  });

  return {
    corridor,
    vehicle,
    roadCondition,
    guessM: numberOrNull(input["guessM"], "guessM", LIMITS.stopM.min, LIMITS.stopM.max),
    actualStopM: numberOrNull(input["actualStopM"], "actualStopM", LIMITS.stopM.min, LIMITS.stopM.max),
    measuredReactionTimeS: numberOrNull(
      input["measuredReactionTimeS"],
      "measuredReactionTimeS",
      LIMITS.reactionS.min,
      LIMITS.reactionS.max,
    ),
    speedSamples,
    beamSeconds,
    phoneGlances: numberIn(input["phoneGlances"], "phoneGlances", LIMITS.phoneGlances.min, LIMITS.phoneGlances.max, true),
    brakeEvent: validateBrakeEvent(input["brakeEvent"]),
    drive,
    fogLampSeconds: numberIn(input["fogLampSeconds"], "fogLampSeconds", bMin, bMax),
  };
}
