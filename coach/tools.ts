// The tools a model may call. Each answers from the drive's facts or from the shared stopping maths, so every
// number the model can quote came out of one of these. validate.ts checks that it quotes nothing else.
import { IRC_REACTION_TIME_S, maxSafeSpeedKmh, stoppingBreakdown } from "../shared/stopping";
import { collectFacts } from "./facts";
import type { CoachContext, ToolDef } from "./types";

export const TOOLS: ToolDef[] = [
  {
    name: "get_facts",
    description:
      "The facts of this drive: the vehicle, road, the player's guess, how they stopped, the moment something appeared (speed, visibility, calculated stopping distance, safe speed), phone glances and beams. Call this first.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "stopping_distance",
    description: "How far it takes to stop from a speed, split into reaction distance and braking distance, for this driver and road.",
    inputSchema: {
      type: "object",
      properties: { speedKmh: { type: "number", description: "Speed in km/h, 0 to 200" } },
      required: ["speedKmh"],
    },
  },
  {
    name: "safe_speed",
    description: "The fastest speed, in km/h, that still stops inside a given visibility, for this driver and road.",
    inputSchema: {
      type: "object",
      properties: { visibilityM: { type: "number", description: "How far the driver can see, metres, 1 to 50000" } },
      required: ["visibilityM"],
    },
  },
];

export interface ToolOutcome {
  ok: boolean;
  result: unknown; // JSON-able. On failure: { error }
}

function num(v: unknown, lo: number, hi: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
}

export function runTool(ctx: CoachContext, name: string, input: Record<string, unknown>): ToolOutcome {
  const run = ctx.run;
  const reactionTimeS = run.measuredReactionTimeS ?? ctx.plan?.reactionTimeS ?? IRC_REACTION_TIME_S;
  const opts = { reactionTimeS, condition: run.roadCondition, vehicle: run.vehicle };
  switch (name) {
    case "get_facts":
      return { ok: true, result: collectFacts(ctx) };
    case "stopping_distance": {
      const v = num(input.speedKmh, 0, 200);
      if (v === null) return { ok: false, result: { error: "speedKmh must be a number from 0 to 200" } };
      const b = stoppingBreakdown(v, opts);
      const reactionM = Math.round(b.reactionM);
      const brakingM = Math.round(b.brakingM);
      return { ok: true, result: { speedKmh: v, reactionM, brakingM, stoppingM: reactionM + brakingM } };
    }
    case "safe_speed": {
      const v = num(input.visibilityM, 1, 50000);
      if (v === null) return { ok: false, result: { error: "visibilityM must be a number from 1 to 50000" } };
      return { ok: true, result: { visibilityM: v, safeSpeedKmh: Math.floor(maxSafeSpeedKmh(v, opts)) } };
    }
    default:
      return { ok: false, result: { error: `unknown tool ${name}` } };
  }
}

// Every number in a JSON value, however deep.
export function numbersIn(value: unknown, out: number[] = []): number[] {
  if (typeof value === "number" && Number.isFinite(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => numbersIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => numbersIn(v, out));
  return out;
}

// Every clock time like "23:30" inside a JSON value's strings, so a message may quote a time a tool gave.
export function stringsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(...(value.match(/\d{1,2}:\d{2}/g) ?? []));
  else if (Array.isArray(value)) value.forEach((v) => stringsIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => stringsIn(v, out));
  return out;
}
