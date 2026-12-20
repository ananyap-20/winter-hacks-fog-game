import type { BrakeEvent, RunSummary } from "../../shared/types";
import { api } from "../api";
import { compareGuess } from "../stats";
import { stoppingDistanceM } from "../../shared/stopping";

// What the sim records during a drive, and sends to the API when the braking truck event ends.
// The shape is Ishaan's RunSummary (shared/types.ts), plus two fields the team still has to add there:
// which drive this was, and how long the fog lamps were on. Nothing in it identifies a person.
//
// Until Ananya's API accepts this shape, it answers 400 and the client just reports the run as not
// stored. The game never waits on it.
// Where the planner looks for the drive just finished. Same value as LAST_RUN_KEY in src/plan/lastrun.ts,
// copied here so the sim doesn't have to load the planner's code.
const LAST_RUN_KEY = "fog.lastRun.v1";

export interface SimRunSummary extends RunSummary {
  drive: "first" | "second";
  fogLampSeconds: number;
}

// The player's guess of their stopping distance, in metres, or null if they skipped it. Ishaan's
// before-drive screen will call setGuess(). Until then, ?guess=40 in the address sets it for testing.
let guessM: number | null = null;

export function setGuess(metres: number | null) {
  guessM = metres !== null && Number.isFinite(metres) ? Math.min(Math.max(Math.round(metres), 1), 500) : null;
}

try {
  const fromUrl = new URLSearchParams(window.location.search).get("guess");
  if (fromUrl) setGuess(Number(fromUrl));
} catch {
  // no window: nothing to read
}

const MAX_SAMPLES = 600;

export class RunLog {
  private samples: { t: number; kmh: number }[] = [];
  private elapsed = 0;
  private sampleTimer = 0;
  private low = 0;
  private high = 0;
  private fog = 0;
  private sent = false;

  reset() {
    this.samples = [];
    this.elapsed = this.sampleTimer = 0;
    this.low = this.high = this.fog = 0;
    this.sent = false;
  }

  // Call every frame the game is running.
  tick(dt: number, speedKmh: number, highBeam: boolean, fogLamps: boolean) {
    this.elapsed += dt;
    if (highBeam) this.high += dt;
    else this.low += dt;
    if (fogLamps) this.fog += dt;
    this.sampleTimer += dt;
    if (this.sampleTimer >= 1) {
      this.sampleTimer -= 1;
      this.samples.push({ t: Math.round(this.elapsed), kmh: Math.round(speedKmh) });
      if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    }
  }

  // How far a car needs to stop from this speed: reaction distance plus braking distance, from
  // Ishaan's shared/stopping.ts (IRC 66), so the crash screen, the replay and the planner agree.
  static needed(kmh: number): number {
    return stoppingDistanceM(Math.max(kmh, 0));
  }

  // Build and send the summary when the braking truck event ends.
  //   actualM: metres from the truck's brake lights coming on to where the car stopped. In a crash the
  //            car never stopped by itself, so this is the distance it would have needed.
  //   marginM: metres left when the car stopped. Negative in a crash: how far short the gap fell.
  // Returns the guess comparison line for the screen, or "" when there was no guess.
  finish(drive: number, event: BrakeEvent, actualM: number): string {
    if (this.sent) return "";
    this.sent = true;
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const actual = Math.max(1, Math.round(actualM));
    const run: SimRunSummary = {
      corridor: "delhi-karnal",
      vehicle: "car",
      roadCondition: "dry",
      guessM,
      actualStopM: actual,
      measuredReactionTimeS: null, // there's no reaction test any more; kept so the API's shape doesn't change
      speedSamples: this.samples.slice(),
      beamSeconds: { low: Math.round(this.low), high: Math.round(this.high) },
      phoneGlances: 0, // the phone isn't built
      brakeEvent: { ...event, km: r1(event.km), marginM: r1(event.marginM) },
      drive: drive <= 1 ? "first" : "second",
      fogLampSeconds: Math.round(this.fog),
    };
    // Keep it for the planner's "Your last drive" (src/plan/lastrun.ts reads this key). Each attempt
    // overwrites the one before, so after a retry it holds the final result. A blocked store is fine.
    try {
      sessionStorage.setItem(LAST_RUN_KEY, JSON.stringify(run));
    } catch {
      // nothing to do: the planner then has no last drive to show
    }
    // Fire and forget. The client's type is Ananya's older shape until she switches to this one.
    void api.postRun(run as never).then((res) => {
      if (res.offline) console.info(`run summary not stored: ${res.reason ?? "offline"}`);
    });
    return guessM === null ? "" : compareGuess({ guessStopM: guessM, actualStopM: actual }).text;
  }
}
