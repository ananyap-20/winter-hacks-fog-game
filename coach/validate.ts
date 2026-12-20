// Checks what a model wrote before a player sees it. Three things must hold:
//   1. Grounded: every number in the text appears in what the tools returned (to the digit it shows).
//   2. In bounds: no claims about accidents or injury, no blame, no lecturing, no praise for speed.
//   3. Short: a debrief is a few lines, not an essay.
// Anything else fails, and the caller falls back to the template. The same check runs on the template's own
// text in the eval, so the template can't drift away from the facts either.

export interface Validation {
  ok: boolean;
  problems: string[];
}

export const MAX_CHARS = 700;
export const MAX_SENTENCES = 7;

// Phrases that must never appear, with why. Matched case-insensitively.
const FORBIDDEN: [RegExp, string][] = [
  [/\b(reduc|prevent|avoid|cut)\w*\s+(road\s+)?(accidents?|crashes|collisions|deaths?|fatalit\w+)/i, "claims about preventing accidents"],
  [/\b(would|could|might|may)\s+(not\s+|never\s+)?(have\s+)?(die[ds]?|been\s+killed|surviv\w+|been\s+(badly\s+)?hurt|injured)\b/i, "speculates about injury or death"],
  [/\b(kill(ed|ing)?|dead|death|fatal\w*|blood\w*|gore|injur\w+|corpse|body|bodies)\b/i, "talks about injury or death"],
  [/\b(your|you'?re at)\s+fault\b|\byou\s+(failed|were\s+(careless|reckless|stupid|foolish|negligent))\b|\bshould\s+be\s+ashamed\b/i, "blames the player"],
  [/\b(always|never)\s+(drive|brake|speed|use|look|check)\b|\byou\s+must\s+(always|never)\b/i, "lectures with a rule"],
  [/\b(great|nice|good|impressive|well\s+done)\s+(speed|driving\s+fast|pace)\b|\bfaster\s+is\s+better\b/i, "praises speed"],
  [/\bbased\s+on\s+a\s+true\s+story\b/i, "claims it is a true story"],
  [/\b(this\s+game|the\s+game|this\s+tool|we|our)\s+(teaches?|makes?\s+you\s+a\s+better\s+driver|improves?\s+your\s+driving)\b/i, "claims to teach driving skill"],
];

// Numbers as people write them: 128, 12.5, 1,200. Times such as 23:30 are kept whole.
const NUMBER = /\d{1,2}:\d{2}|\d[\d,]*(?:\.\d+)?/g;

function parse(token: string): number {
  return Number(token.replace(/,/g, ""));
}

export function numbersInText(text: string): string[] {
  return text.match(NUMBER) ?? [];
}

// `allowed` holds the numbers the tools returned and the times (as "23:30") the caller allows.
export function validateText(text: string, allowed: { numbers: number[]; strings?: string[] }): Validation {
  const problems: string[] = [];
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, problems: ["empty"] };
  if (trimmed.length > MAX_CHARS) problems.push(`too long: ${trimmed.length} characters, at most ${MAX_CHARS}`);
  const sentences = trimmed.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > MAX_SENTENCES) problems.push(`too many sentences: ${sentences.length}, at most ${MAX_SENTENCES}`);

  for (const [re, why] of FORBIDDEN) if (re.test(trimmed)) problems.push(`not allowed: ${why}`);

  const strings = new Set(allowed.strings ?? []);
  for (const token of numbersInText(trimmed)) {
    if (token.includes(":")) {
      if (!strings.has(token)) problems.push(`time ${token} is not in the facts`);
      continue;
    }
    const n = parse(token);
    const decimals = token.includes(".") ? token.split(".")[1].length : 0;
    const tolerance = decimals > 0 ? 0.5 * 10 ** -decimals : 0.5;
    if (!allowed.numbers.some((a) => Math.abs(a - n) <= tolerance + 1e-9)) {
      problems.push(`number ${token} is not in the facts`);
    }
  }
  return { ok: problems.length === 0, problems };
}
