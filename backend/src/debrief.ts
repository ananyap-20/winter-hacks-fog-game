// Template text only. No AI model, no Bedrock. Every number comes from the run itself
// or from the stopping formula in backend/plan.ts. It describes what happened and never lectures,
// and it makes no claim about accidents.
import type { RunSummary } from "../types.ts";
import { BRAKE_MS2, REACTION_S, stoppingDistanceM } from "../plan.ts";

const round = (n: number) => Math.round(n);

export function buildDebrief(run: RunSummary): string[] {
  const lines: string[] = [];
  const event = run.brakeEvent; // null when the player never had to brake
  const guess = run.guessM; // null when the player skipped the guess
  const actual = run.actualStopM; // null when they never had to stop

  if (guess !== null && actual !== null) {
    const diff = round(Math.abs(guess - actual));
    const verdict =
      diff <= Math.max(5, actual * 0.1)
        ? "That was close."
        : guess < actual
          ? `That was ${diff} m short.`
          : `That was ${diff} m long.`;
    lines.push(`You guessed ${round(guess)} m. It took ${round(actual)} m. ${verdict}`);
  }

  if (event) {
    // The formula, laid out for the speed they were going when the brake event began.
    const v = event.speedKmh / 3.6;
    const reaction = round(v * REACTION_S);
    const braking = round((v * v) / (2 * BRAKE_MS2));
    if (event.speedKmh > 0) {
      lines.push(
        `At ${round(event.speedKmh)} km/h, stopping needs about ${round(stoppingDistanceM(event.speedKmh))} m: ` +
          `${reaction} m before the brakes bite (${REACTION_S} s to react) and ${braking} m of braking.`,
      );
    }

    const stopNeeded = Math.max(actual ?? 0, stoppingDistanceM(event.speedKmh));
    lines.push(
      stopNeeded > event.visibilityM
        ? `You could see about ${round(event.visibilityM)} m. That is less than the distance needed to stop.`
        : `You could see about ${round(event.visibilityM)} m. That was enough room to stop.`,
    );
  }

  if (run.beamSeconds.high > 0) {
    lines.push(`High beam was on for ${round(run.beamSeconds.high)} s. In fog it lights the fog in front of you more than the road.`);
  }
  if (run.fogLampSeconds > 0) {
    lines.push(`Fog lamps were on for ${round(run.fogLampSeconds)} s.`);
  }

  if (run.phoneGlances > 0) {
    const count = `You looked at the phone ${run.phoneGlances} time${run.phoneGlances === 1 ? "" : "s"}.`;
    lines.push(
      event
        ? `${count} One second of looking away at ${round(event.speedKmh)} km/h is about ${round(event.speedKmh / 3.6)} m driven without watching the road.`
        : count,
    );
  }

  if (lines.length === 0) lines.push("There was no braking in this drive, so there is nothing to compare.");
  return lines;
}
