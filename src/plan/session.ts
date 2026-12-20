// What the planner hands to the drive: the trip the player chose and their guess of the stopping distance.
// Stored in sessionStorage under one key. The sim (Aryan) reads it with loadSession() to fill in
// RunSummary.guessM, and src/stats compares it with how far the player really took to stop.
import type { RoadCondition, VehicleClass } from "../../shared/types";

export const SESSION_KEY = "fog.plan.v1";
export const GUESS_SPEED_KMH = 80; // the speed the guess is asked at
export const GUESS_MIN_M = 1; // the backend rejects guesses outside 1 to 500 m
export const GUESS_MAX_M = 500;

export interface PlanSession {
  version: 1;
  corridor: string;
  departureISO: string;
  vehicle: VehicleClass;
  roadCondition: RoadCondition;
  reactionTimeS: number;
  guessSpeedKmh: number;
  guessM: number | null; // null = skipped
  calculatedM: number; // what the maths says at guessSpeedKmh, for the same conditions
}

// A guess typed by a person: "150", "150 m", " 150.4 ". Returns whole metres, or null if it isn't one.
export function parseGuess(text: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:m|metres|meters)?\s*$/i.exec(text);
  if (!m) return null;
  const n = Math.round(Number(m[1]));
  return n >= GUESS_MIN_M && n <= GUESS_MAX_M ? n : null;
}

export function parseReaction(text: string): number | null {
  const n = Number(text.trim());
  return Number.isFinite(n) && n >= 0.5 && n <= 5 ? n : null;
}

type Store = Pick<Storage, "getItem" | "setItem">;

export function saveSession(s: PlanSession, store: Store = sessionStorage): void {
  try {
    store.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // Storage can be blocked. The drive then simply has no guess.
  }
}

export function loadSession(store: Store = sessionStorage): PlanSession | null {
  try {
    const raw = store.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as PlanSession;
    if (s.version !== 1 || typeof s.corridor !== "string") return null;
    return s;
  } catch {
    return null;
  }
}
