// Checks the coach endpoint's answer before it goes on screen. It is text from the network.
export const MAX_LINES = 10;
export const MAX_LINE_CHARS = 400;

export function coachResponseShape(body: unknown): { source: "ai" | "template"; lines: string[] } | null {
  if (typeof body !== "object" || body === null) return null;
  const { source, lines } = body as { source?: unknown; lines?: unknown };
  if (source !== "ai" && source !== "template") return null;
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > MAX_LINES) return null;
  if (!lines.every((l) => typeof l === "string" && l.trim().length > 0 && l.length <= MAX_LINE_CHARS)) return null;
  return { source, lines: lines as string[] };
}
