// The adaptive replay: after a stop, the sim replays the moment with ghost cars at different speeds. Instead of
// always 60, 80 and 100, we pick the speeds that explain this player's stop, and say why in one line.
import { maxSafeSpeedKmh, stoppingBreakdown, IRC_REACTION_TIME_S } from "../shared/stopping";
import { generate, toLines } from "./generate";
import type { CoachContext, CoachResult, Llm, ToolDef } from "./types";

export const DEFAULT_GHOSTS_KMH = [60, 80, 100]; // what the sim shows when there is nothing to adapt to
const MAX_GHOST_KMH = 130;
const MIN_GHOST_KMH = 10;

export interface ReplayChoice {
  adapted: boolean; // false = the default speeds
  focusKm: number | null; // where on the route the stop happened
  visibilityM: number | null; // how far the player could see
  ghosts: { speedKmh: number; stoppingM: number; stopsInsideSight: boolean }[]; // slowest first
}

const to5 = (n: number) => Math.round(n / 5) * 5;
const clamp = (n: number) => Math.min(MAX_GHOST_KMH, Math.max(MIN_GHOST_KMH, n));

export function chooseReplay(ctx: CoachContext): ReplayChoice {
  const run = ctx.run;
  const reactionTimeS = run.measuredReactionTimeS ?? ctx.plan?.reactionTimeS ?? IRC_REACTION_TIME_S;
  const opts = { reactionTimeS, condition: run.roadCondition, vehicle: run.vehicle };
  const b = run.brakeEvent;
  const ghost = (speed: number, vis: number | null) => {
    const stoppingM = Math.round(stoppingBreakdown(speed, opts).totalM);
    return { speedKmh: speed, stoppingM, stopsInsideSight: vis === null ? false : stoppingM <= vis };
  };

  if (!b) return { adapted: false, focusKm: null, visibilityM: null, ghosts: DEFAULT_GHOSTS_KMH.map((s) => ghost(s, null)) };

  const vis = Math.round(b.visibilityM);
  const safe = clamp(Math.floor(maxSafeSpeedKmh(vis, opts) / 5) * 5);
  const player = clamp(to5(b.speedKmh));
  const speeds = new Set<number>([safe, player]);
  // If the player was already at or under the safe speed, show a faster car so they can see what speed costs
  if (player <= safe + 5) speeds.add(clamp(player + 20));
  // Always at least three, spread out
  const sorted = () => [...speeds].sort((a, c) => a - c);
  while (speeds.size < 3) {
    const s = sorted();
    const mid = to5((s[0] + s[s.length - 1]) / 2);
    if (!speeds.has(mid) && mid > s[0] && mid < s[s.length - 1]) speeds.add(mid);
    else speeds.add(clamp(s[s.length - 1] + 20));
  }
  return {
    adapted: true,
    focusKm: Math.round(b.km),
    visibilityM: vis,
    ghosts: sorted().slice(0, 4).map((s) => ghost(s, vis)),
  };
}

const list = (xs: number[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function replayTemplate(choice: ReplayChoice): string[] {
  if (!choice.adapted || choice.visibilityM === null) {
    return [`No stop to explain this time, so the ghosts drive at ${list(choice.ghosts.map((g) => g.speedKmh))} km/h.`];
  }
  const inside = choice.ghosts.filter((g) => g.stopsInsideSight);
  const outside = choice.ghosts.filter((g) => !g.stopsInsideSight);
  const lines = [
    `You could see ${choice.visibilityM} m, so the ghosts drive at ${list(choice.ghosts.map((g) => g.speedKmh))} km/h and you can see where each one stops.`,
  ];
  if (inside.length > 0 && outside.length > 0) {
    const fastestInside = inside[inside.length - 1];
    const slowestOutside = outside[0];
    lines.push(
      `${fastestInside.speedKmh} km/h stops in ${fastestInside.stoppingM} m, inside what you could see. ${slowestOutside.speedKmh} km/h needs ${slowestOutside.stoppingM} m, which is further.`,
    );
  } else if (outside.length > 0) {
    lines.push(`Even the slowest ghost, ${outside[0].speedKmh} km/h, needs ${outside[0].stoppingM} m, which is further than you could see.`);
  } else {
    lines.push(`Every ghost stops inside the ${choice.visibilityM} m. The fastest, ${inside[inside.length - 1].speedKmh} km/h, needs ${inside[inside.length - 1].stoppingM} m.`);
  }
  return lines;
}

const TOOL: ToolDef = {
  name: "get_replay",
  description: "The ghost speeds chosen for this replay, how far each needs to stop, and how far the player could see.",
  inputSchema: { type: "object", properties: {} },
};

const SYSTEM = `You write one or two short sentences, shown during a replay, saying why the ghost cars drive at the speeds they do. Call get_replay first.

Rules:
- Every number must come from get_replay. Do not work anything out or round anything yourself.
- Compare each ghost's stopping distance with how far the player could see.
- Do not mention accidents, injury or blame. No rules, no lecturing. Plain text, no emoji.`;

export async function replayRationale(ctx: CoachContext, llm?: Llm): Promise<CoachResult & { choice: ReplayChoice }> {
  const choice = chooseReplay(ctx);
  const lines = replayTemplate(choice);
  if (!llm) return { source: "template", lines, reason: "no model given", toolsUsed: [], choice };
  try {
    const g = await generate({
      system: SYSTEM,
      user: "Write the line.",
      llm,
      ctx,
      tools: [TOOL],
      extraTools: { get_replay: () => choice },
    });
    return { source: "ai", lines: toLines(g.text), toolsUsed: g.toolsUsed, choice };
  } catch (err) {
    return { source: "template", lines, reason: err instanceof Error ? err.message : "unknown error", toolsUsed: [], choice };
  }
}
