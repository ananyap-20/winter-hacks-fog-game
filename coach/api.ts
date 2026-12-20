// The body of the coach endpoint, with no AWS in it. The Lambda reads the JSON, calls coachResponse(), and
// sends back { status, body }. Hand-written checks, like backend/src/validate.ts: the sim's summary is
// untrusted input that ends up in a model prompt's tools, so it is checked and copied field by field.
import type { RunSummary } from "../shared/types";
import { debrief } from "./debrief";
import type { Llm } from "./types";

export type ParsedRun = { ok: true; run: RunSummary } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const numOrNull = (v: unknown, lo: number, hi: number) => v === null || num(v, lo, hi);

export const MAX_SAMPLES = 600;

// Accepts the shared RunSummary (extra fields such as `drive` are ignored, not rejected: the sim adds some).
export function parseRun(raw: unknown): ParsedRun {
  if (!isObj(raw)) return { ok: false, error: "the body must be a JSON object" };
  const bad = (what: string): ParsedRun => ({ ok: false, error: what });

  if (typeof raw.corridor !== "string" || raw.corridor.length === 0 || raw.corridor.length > 64) return bad("corridor");
  if (raw.vehicle !== "car" && raw.vehicle !== "truck" && raw.vehicle !== "twoWheeler") return bad("vehicle");
  if (raw.roadCondition !== "dry" && raw.roadCondition !== "wet") return bad("roadCondition");
  if (!numOrNull(raw.guessM, 1, 500)) return bad("guessM");
  if (!numOrNull(raw.actualStopM, 1, 500)) return bad("actualStopM");
  if (!numOrNull(raw.measuredReactionTimeS, 0.1, 5)) return bad("measuredReactionTimeS");
  if (!num(raw.phoneGlances, 0, 100) || !Number.isInteger(raw.phoneGlances)) return bad("phoneGlances");

  if (!Array.isArray(raw.speedSamples) || raw.speedSamples.length > MAX_SAMPLES) return bad("speedSamples");
  const speedSamples: { t: number; kmh: number }[] = [];
  for (const s of raw.speedSamples) {
    if (!isObj(s) || !num(s.t, 0, 1e6) || !num(s.kmh, 0, 200)) return bad("speedSamples");
    speedSamples.push({ t: s.t, kmh: s.kmh });
  }

  const beam = raw.beamSeconds;
  if (!isObj(beam) || !num(beam.low, 0, 1e6) || !num(beam.high, 0, 1e6)) return bad("beamSeconds");

  let brakeEvent: RunSummary["brakeEvent"] = null;
  if (raw.brakeEvent !== null && raw.brakeEvent !== undefined) {
    const b = raw.brakeEvent;
    if (!isObj(b) || !num(b.km, 0, 5000) || !num(b.speedKmh, 0, 200) || !num(b.visibilityM, 1, 50000) || typeof b.stoppedInTime !== "boolean" || !num(b.marginM, -10000, 10000)) {
      return bad("brakeEvent");
    }
    brakeEvent = { km: b.km, speedKmh: b.speedKmh, visibilityM: b.visibilityM, stoppedInTime: b.stoppedInTime, marginM: b.marginM };
  }

  return {
    ok: true,
    run: {
      corridor: raw.corridor,
      vehicle: raw.vehicle,
      roadCondition: raw.roadCondition,
      guessM: raw.guessM as number | null,
      actualStopM: raw.actualStopM as number | null,
      measuredReactionTimeS: raw.measuredReactionTimeS as number | null,
      speedSamples,
      beamSeconds: { low: beam.low, high: beam.high },
      phoneGlances: raw.phoneGlances,
      brakeEvent,
    },
  };
}

export interface CoachBody {
  source: "ai" | "template";
  lines: string[];
}

// Never leaks why a model was skipped: provider error text stays in the Lambda's own log.
export async function coachResponse(raw: unknown, llm?: Llm): Promise<{ status: 200 | 400; body: CoachBody | { error: string } }> {
  const parsed = parseRun(raw);
  if (!parsed.ok) return { status: 400, body: { error: `bad request: ${parsed.error}` } };
  const result = await debrief({ run: parsed.run, plan: null }, llm);
  return { status: 200, body: { source: result.source, lines: result.lines } };
}
