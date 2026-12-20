// Runs a model with tools until it writes text, then checks the text. Throws a short reason if anything is
// off, so each caller can fall back to its template in one place.
import { numbersIn, runTool, stringsIn, TOOLS } from "./tools";
import { MAX_TOKENS } from "./prompt";
import { validateText } from "./validate";
import type { Block, CoachContext, Llm, Message, ToolDef } from "./types";

export const MAX_TURNS = 5;

export interface Generated {
  text: string;
  toolsUsed: string[];
}

export interface GenerateOptions {
  system: string;
  user: string;
  llm: Llm;
  ctx: CoachContext;
  tools?: ToolDef[];
  // Tools that answer from something other than the drive (a plan, a replay). Name -> function, listed in `tools` too.
  extraTools?: Record<string, (input: Record<string, unknown>) => unknown>;
  // Extra numbers and times the answer may use, beyond the tool results (e.g. clock times of a plan).
  extraNumbers?: number[];
  extraStrings?: string[];
  maxTurns?: number;
}

export class Rejected extends Error {}

export async function generate(o: GenerateOptions): Promise<Generated> {
  const messages: Message[] = [{ role: "user", content: [{ type: "text", text: o.user }] }];
  const allowed: number[] = [...(o.extraNumbers ?? [])];
  const allowedStrings: string[] = [...(o.extraStrings ?? [])];
  const toolsUsed: string[] = [];
  const tools = o.tools ?? TOOLS;

  for (let turn = 0; turn < (o.maxTurns ?? MAX_TURNS); turn++) {
    const res = await o.llm({ system: o.system, messages, tools, maxTokens: MAX_TOKENS });
    messages.push({ role: "assistant", content: res.content });

    const calls = res.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
    if (calls.length > 0) {
      const results: Block[] = calls.map((c) => {
        if (!tools.some((t) => t.name === c.name)) {
          return { type: "tool_result", toolUseId: c.id, text: JSON.stringify({ error: `unknown tool ${c.name}` }) };
        }
        const custom = o.extraTools?.[c.name];
        const out = custom ? { ok: true, result: custom(c.input ?? {}) } : runTool(o.ctx, c.name, c.input ?? {});
        if (out.ok) {
          toolsUsed.push(c.name);
          numbersIn(out.result, allowed);
          stringsIn(out.result, allowedStrings);
        }
        return { type: "tool_result", toolUseId: c.id, text: JSON.stringify(out.result) };
      });
      messages.push({ role: "user", content: results });
      continue;
    }

    if (res.stop === "max_tokens") throw new Rejected("the answer was cut off");
    const text = res.content
      .filter((b): b is Extract<Block, { type: "text" }> => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .trim();
    if (toolsUsed.length === 0) throw new Rejected("the model answered without calling any tool");
    const v = validateText(text, { numbers: allowed, strings: allowedStrings });
    if (!v.ok) throw new Rejected(v.problems.join("; "));
    return { text, toolsUsed };
  }
  throw new Rejected("the model kept calling tools and never answered");
}

// Split a model's paragraph into lines for the screen.
export function toLines(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}
