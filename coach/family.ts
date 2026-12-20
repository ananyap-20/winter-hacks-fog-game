// The message to send family before a trip: when you leave, when you should arrive, and where to expect fog.
// Written from the plan, so every number and time in it is the plan's. A model may reword it; the template is
// what you get without one, or when the model's version doesn't check out.
import { summarisePlan, type PlanSummary } from "../shared/plan";
import type { Corridor, Plan } from "../shared/types";
import { generate, toLines } from "./generate";
import type { CoachContext, CoachResult, Llm, ToolDef } from "./types";


export interface FamilyInput {
  plan: Plan;
  corridor: Corridor;
  forecastIsReal: boolean; // false for made-up numbers: then the message says nothing about the weather
}

const bare = (s: string) => s.replace(/\s*\(.*\)$/, "").trim();
const clock = (iso: string) => iso.slice(11, 16);

function nearestPlace(corridor: Corridor, km: number): string | null {
  let best: { name: string; d: number } | null = null;
  for (const p of corridor.places ?? []) {
    const d = Math.abs(p.km - km);
    if (!best || d < best.d) best = { name: p.name, d };
  }
  return best && best.d <= 8 ? best.name : null;
}

// The facts the message may use. This object is also what the model's tool returns.
export function familyFacts(input: FamilyInput, summary: PlanSummary = summarisePlan(input.plan)) {
  const [from, to] = input.corridor.name.split(/\s+to\s+/).map((s) => bare(s));
  const worst = [...summary.problemStretches].sort((a, b) => a.safeSpeedKmh - b.safeSpeedKmh)[0] ?? null;
  return {
    from,
    to: to ?? from,
    departClock: clock(input.plan.departureISO),
    arriveClock: clock(summary.arrivalISO),
    lengthKm: Math.round(summary.lengthKm),
    durationHours: Math.floor(summary.durationMin / 60),
    durationMinutes: summary.durationMin % 60,
    forecastIsReal: input.forecastIsReal,
    fog: worst
      ? {
          place: nearestPlace(input.corridor, (worst.startKm + worst.endKm) / 2),
          safeSpeedKmh: worst.safeSpeedKmh,
          visibilityM: worst.minVisibilityM,
        }
      : null,
  };
}

export function familyTemplate(input: FamilyInput): string[] {
  const f = familyFacts(input);
  const dur = f.durationHours > 0 ? `${f.durationHours} h ${f.durationMinutes} min` : `${f.durationMinutes} min`;
  const lines = [
    `I'm leaving ${f.from} at ${f.departClock} for ${f.to}. It is about ${f.lengthKm} km and should take around ${dur}, so I should get there around ${f.arriveClock}.`,
  ];
  if (f.forecastIsReal) {
    lines.push(
      f.fog
        ? `The forecast shows fog${f.fog.place ? ` near ${f.fog.place}` : " on the way"}, down to about ${f.fog.visibilityM} m. I'll keep to about ${f.fog.safeSpeedKmh} km/h there and stop for a break if it gets thick.`
        : "The forecast looks clear for the whole way.",
    );
  }
  lines.push("I'll message you when I get there.");
  return lines;
}

const TOOL: ToolDef = {
  name: "get_trip",
  description: "The trip: where from and to, departure and arrival clock times, length, duration, and the foggiest stretch with the speed to keep to there.",
  inputSchema: { type: "object", properties: {} },
};

const SYSTEM = `You help someone write a short, friendly message to their family before a drive. Call get_trip first, then write the message in the first person, 2 to 4 short sentences, plain text, no emoji.

Rules:
- Every number and clock time must come from get_trip. Do not work out or round anything yourself.
- If forecastIsReal is false, say nothing about the weather or fog.
- Do not say the trip is safe, and do not promise anything about the weather. Say nothing about accidents.`;

export async function familyMessage(input: FamilyInput, llm?: Llm): Promise<CoachResult> {
  const lines = familyTemplate(input);
  if (!llm) return { source: "template", lines, reason: "no model given", toolsUsed: [] };
  const facts = familyFacts(input);
  const ctx = {} as CoachContext; // these tools never read the drive
  try {
    const g = await generate({
      system: SYSTEM,
      user: "Write the message.",
      llm,
      ctx,
      tools: [TOOL],
      extraTools: { get_trip: () => facts },
    });
    return { source: "ai", lines: toLines(g.text), toolsUsed: g.toolsUsed };
  } catch (err) {
    return { source: "template", lines, reason: err instanceof Error ? err.message : "unknown error", toolsUsed: [] };
  }
}
