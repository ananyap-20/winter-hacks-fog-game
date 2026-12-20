// "Your last drive": the coach's debrief of the drive the player just finished, shown on the planner page
// (the ending screen's "press P" leads here). The sim stores its run summary under LAST_RUN_KEY.
//
// Tries the coach endpoint (POST /coach, where a model may write the text, and the server checks it), and
// falls back to the template on this device, so a debrief always appears. `source` says which one it was,
// so the screen never calls template text AI.
import { coachResponseShape } from "./coachShape";
import { debrief } from "../../coach/debrief";
import { parseRun } from "../../coach/api";
import type { RunSummary } from "../../shared/types";

export const LAST_RUN_KEY = "fog.lastRun.v1";
export const COACH_TIMEOUT_MS = 15000; // a model may take a few calls

export type CoachSource = "ai" | "template" | "local";
export interface CoachLines {
  source: CoachSource;
  lines: string[];
}

export function loadLastRun(store: Pick<Storage, "getItem"> = sessionStorage): RunSummary | null {
  try {
    const raw = store.getItem(LAST_RUN_KEY);
    if (!raw) return null;
    const p = parseRun(JSON.parse(raw));
    return p.ok ? p.run : null;
  } catch {
    return null;
  }
}

function envApiUrl(): string {
  try {
    return import.meta.env.VITE_API_URL ?? "";
  } catch {
    return "";
  }
}

export interface CoachDeps {
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export async function getCoachLines(run: RunSummary, deps: CoachDeps = {}): Promise<CoachLines> {
  const local = async (): Promise<CoachLines> => ({ source: "local", lines: (await debrief({ run, plan: null })).lines });
  const base = (deps.baseUrl ?? envApiUrl()).replace(/\/+$/, "");
  if (!base) return local();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? COACH_TIMEOUT_MS);
  try {
    const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    const res = await doFetch(`${base}/coach`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(run),
    });
    if (!res.ok) return local();
    const shaped = coachResponseShape(await res.json());
    return shaped ?? local();
  } catch {
    return local();
  } finally {
    clearTimeout(timer);
  }
}
