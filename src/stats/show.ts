import type { RunSummary } from "../../backend/types.ts";
import { compareGuess } from "./compare.ts";

// Same look as the on-screen switch text in src/ui/toast.ts: small monospace, light grey,
// soft black shadow. No card, no background, no icons. The caller decides where the div sits.
export const RUN_RESULT_STYLE =
  "font-family: monospace; font-size: 14px; letter-spacing: 1px; color: #cfd3d6; " +
  "text-shadow: 0 0 4px #000, 0 0 2px #000; text-align: center; white-space: pre-line; pointer-events: none;";

// The bit of an HTMLDivElement we touch, so this also runs on a stand-in in tests.
export interface RunResultTarget {
  style: { cssText: string };
  textContent: string | null;
}

// Fills the div with what the player guessed and what happened. Plain text, two lines.
// With no guess, or no stop, there is nothing to compare, so the div is left empty.
export function showRunResult(div: RunResultTarget, run: RunSummary): void {
  const lines: string[] = [];
  if (run.guessM !== null && run.actualStopM !== null) {
    const guess = compareGuess({ guessStopM: run.guessM, actualStopM: run.actualStopM });
    lines.push(guess.text);
    if (run.brakeEvent) {
      const sight = Math.round(run.brakeEvent.visibilityM);
      lines.push(
        guess.actualM > sight
          ? `you could see about ${sight} m. that is less than it took to stop.`
          : `you could see about ${sight} m.`,
      );
    }
  }
  div.style.cssText = RUN_RESULT_STYLE;
  div.textContent = lines.join("\n");
}
