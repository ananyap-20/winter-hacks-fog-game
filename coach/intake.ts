// Natural-language trip intake: "leaving for Karnal at 11 tonight in my truck, it's drizzling" becomes the
// fields of the planner form. A plain parser does the work offline. A model can read looser wording, but its
// answer is only used for fields that pass the same checks, and never overrides a good value with a bad one.
import { toIstISO } from "../shared/plan";
import type { RoadCondition, VehicleClass } from "../shared/types";
import type { Llm, ToolDef } from "./types";

export interface IntakeCorridor {
  id: string; // "delhi-karnal": the two ends of the route, in order
  name: string;
}

export interface TripFields {
  corridor?: string;
  vehicle?: VehicleClass;
  roadCondition?: RoadCondition;
  departureISO?: string;
  reactionTimeS?: number;
}

export interface Intake {
  fields: TripFields;
  missing: (keyof TripFields)[]; // what the text didn't say, among corridor, vehicle, roadCondition, departureISO
  source: "parser" | "ai";
}

const VEHICLES = ["car", "truck", "twoWheeler"] as const;
const CONDITIONS = ["dry", "wet"] as const;
const IST_MS = 5.5 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;
const WINDOW_BEFORE_MS = HOUR_MS; // a departure may be up to an hour in the past (typed a moment ago)
const WINDOW_AFTER_MS = 48 * HOUR_MS;

export function parseTripText(text: string, corridors: IntakeCorridor[], nowMs: number): Intake {
  const t = text.toLowerCase();
  const fields: TripFields = {};

  // Corridor: the ends of the route named in the text. Delhi is on two routes, so it alone is not enough.
  const scored = corridors
    .map((c) => ({ id: c.id, score: c.id.split("-").filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  if (scored.length > 0 && (scored.length === 1 || scored[0].score > scored[1].score)) fields.corridor = scored[0].id;

  if (/\b(truck|lorry|trailer|tanker)\b/.test(t)) fields.vehicle = "truck";
  else if (/\b(bike|motorbike|motorcycle|scooter|scooty|two[- ]?wheeler|bullet|moped)\b/.test(t)) fields.vehicle = "twoWheeler";
  else if (/\b(car|sedan|suv|hatchback|taxi|cab|jeep)\b/.test(t)) fields.vehicle = "car";

  if (/\b(rain|raining|rainy|wet|drizzl\w*|slippery|puddles?)\b/.test(t)) fields.roadCondition = "wet";
  else if (/\bdry\b/.test(t)) fields.roadCondition = "dry";

  const rt = /reaction(?:\s+time)?\s*(?:is|of|=|:)?\s*(\d(?:\.\d)?)\s*(?:s|sec|seconds)?\b/.exec(t);
  if (rt) {
    const n = Number(rt[1]);
    if (n >= 0.5 && n <= 5) fields.reactionTimeS = n;
  }

  const ms = departureMs(t, nowMs);
  if (ms !== null) fields.departureISO = toIstISO(ms);

  const missing = (["corridor", "vehicle", "roadCondition", "departureISO"] as const).filter((k) => fields[k] === undefined);
  return { fields, missing: [...missing], source: "parser" };
}

// Turn "11pm", "at 6:30 tomorrow morning", "tonight", "right now" into a time. Returns null if there is none.
function departureMs(t: string, nowMs: number): number | null {
  if (/\b(right now|now|asap|immediately|leaving now)\b/.test(t)) return Math.ceil(nowMs / (30 * 60000)) * 30 * 60000;

  let hour: number | null = null;
  let minute = 0;
  let meridiem: "am" | "pm" | null = null;
  const clock = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/.exec(t) ?? /\b(?:at|around|by|after|before)\s+(\d{1,2})(?::(\d{2}))?\b/.exec(t);
  if (clock) {
    hour = Number(clock[1]);
    minute = clock[2] ? Number(clock[2]) : 0;
    const m = clock[3]?.replace(/\./g, "");
    meridiem = m === "am" || m === "pm" ? m : null;
  } else if (/\bmidnight\b/.test(t)) {
    hour = 0;
    meridiem = "am";
  } else if (/\bnoon\b/.test(t)) {
    hour = 12;
    meridiem = "pm";
  }
  if (hour === null || minute > 59 || hour > 24) {
    // No clock time: a part of the day alone is enough for a guess
    if (/\b(tonight|this evening)\b/.test(t)) {
      hour = 21;
      meridiem = null;
      minute = 0;
    } else return null;
  }
  const dayWord = /\b(tomorrow|tmrw)\b/.test(t) ? 1 : 0;
  if (meridiem === "pm" && hour < 12) hour += 12;
  else if (meridiem === "am" && hour === 12) hour = 0;
  else if (meridiem === null && hour <= 12) {
    // "at 6": take the reading that fits the words, else the next one that comes round
    if (/\b(morning|dawn|am)\b/.test(t)) hour = hour === 12 ? 0 : hour;
    else if (/\b(night|tonight|evening|afternoon|pm)\b/.test(t)) hour = hour === 12 ? 12 : hour + 12;
    else hour = -hour; // decide below
  }

  const ist = new Date(nowMs + IST_MS);
  const dayStart = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS; // today 00:00 IST, in real ms
  const at = (day: number, h: number) => dayStart + day * 24 * HOUR_MS + h * HOUR_MS + minute * 60000;

  if (hour < 0) {
    const h = -hour;
    const candidates = [at(dayWord, h % 12), at(dayWord, (h % 12) + 12), at(dayWord + 1, h % 12)].filter((c) => c >= nowMs - WINDOW_BEFORE_MS);
    return candidates.length ? Math.min(...candidates) : null;
  }
  let ms = at(dayWord, hour % 24);
  if (dayWord === 0 && ms < nowMs - WINDOW_BEFORE_MS) ms = at(1, hour % 24); // "at 5am" said at noon means tomorrow
  return ms;
}

// ---- With a model ----

export const SET_TRIP: ToolDef = {
  name: "set_trip",
  description: "Fill in the trip form from what the person wrote. Leave out anything they did not say.",
  inputSchema: {
    type: "object",
    properties: {
      corridor: { type: "string", description: "The id of one of the listed roads" },
      vehicle: { type: "string", enum: [...VEHICLES] },
      roadCondition: { type: "string", enum: [...CONDITIONS] },
      departureISO: { type: "string", description: "ISO 8601 with the +05:30 offset" },
      reactionTimeS: { type: "number", description: "Seconds, 0.5 to 5, only if they gave one" },
    },
  },
};

export function intakeSystem(corridors: IntakeCorridor[], nowISO: string): string {
  return `You fill in a trip-planning form from a short message. The time now in India is ${nowISO}. Call set_trip once with only the fields the message states or clearly implies. The roads are: ${corridors.map((c) => `${c.id} (${c.name})`).join("; ")}. Do not guess a field the message doesn't cover.`;
}

// Keep only fields that pass the checks. Anything else is dropped, not repaired.
export function checkFields(raw: Record<string, unknown>, corridors: IntakeCorridor[], nowMs: number): TripFields {
  const out: TripFields = {};
  if (typeof raw.corridor === "string" && corridors.some((c) => c.id === raw.corridor)) out.corridor = raw.corridor;
  if (typeof raw.vehicle === "string" && (VEHICLES as readonly string[]).includes(raw.vehicle)) out.vehicle = raw.vehicle as VehicleClass;
  if (typeof raw.roadCondition === "string" && (CONDITIONS as readonly string[]).includes(raw.roadCondition)) out.roadCondition = raw.roadCondition as RoadCondition;
  if (typeof raw.departureISO === "string" && /[+-]\d\d:\d\d$|Z$/.test(raw.departureISO)) {
    const ms = Date.parse(raw.departureISO);
    if (Number.isFinite(ms) && ms >= nowMs - WINDOW_BEFORE_MS && ms <= nowMs + WINDOW_AFTER_MS) out.departureISO = toIstISO(ms);
  }
  if (typeof raw.reactionTimeS === "number" && raw.reactionTimeS >= 0.5 && raw.reactionTimeS <= 5) out.reactionTimeS = raw.reactionTimeS;
  return out;
}

export async function parseTripWithModel(text: string, corridors: IntakeCorridor[], nowMs: number, llm?: Llm): Promise<Intake> {
  const base = parseTripText(text, corridors, nowMs);
  if (!llm) return base;
  try {
    const res = await llm({
      system: intakeSystem(corridors, toIstISO(nowMs)),
      messages: [{ role: "user", content: [{ type: "text", text }] }],
      tools: [SET_TRIP],
      maxTokens: 300,
    });
    const call = res.content.find((b) => b.type === "tool_use" && b.name === "set_trip");
    if (!call || call.type !== "tool_use") return base;
    const fields: TripFields = { ...base.fields, ...checkFields(call.input, corridors, nowMs) };
    const missing = (["corridor", "vehicle", "roadCondition", "departureISO"] as const).filter((k) => fields[k] === undefined);
    return { fields, missing: [...missing], source: "ai" };
  } catch {
    return base;
  }
}
