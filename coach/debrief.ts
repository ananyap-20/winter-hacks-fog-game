// The grounded debrief: ask a model if one is given, check what it says, and fall back to the template.
// It never throws and always returns something the player can read.
import { generate, toLines } from "./generate";
import { DEBRIEF_SYSTEM, DEBRIEF_USER } from "./prompt";
import { templateDebrief } from "./template";
import type { CoachContext, CoachResult, Llm } from "./types";

export async function debrief(ctx: CoachContext, llm?: Llm): Promise<CoachResult> {
  const lines = templateDebrief(ctx);
  if (!llm) return { source: "template", lines, reason: "no model given", toolsUsed: [] };
  try {
    const g = await generate({ system: DEBRIEF_SYSTEM, user: DEBRIEF_USER, llm, ctx });
    return { source: "ai", lines: toLines(g.text), toolsUsed: g.toolsUsed };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "unknown error";
    return { source: "template", lines, reason, toolsUsed: [] };
  }
}
