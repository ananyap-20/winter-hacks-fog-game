export type GuessVerdict = "short" | "long" | "close";

export interface GuessComparison {
  guessM: number;
  actualM: number;
  errorM: number; // guess minus actual. Negative = the guess was too short
  verdict: GuessVerdict;
  text: string;
}

// A guess within 10% (or 5 m, whichever is more) of the real distance counts as close.
const CLOSE_FRACTION = 0.1;
const CLOSE_MIN_M = 5;

// How far off was the player's guess of their stopping distance? Pure: no DOM, no network.
export function compareGuess(summary: { guessStopM: number; actualStopM: number }): GuessComparison {
  const guessM = Math.round(summary.guessStopM);
  const actualM = Math.round(summary.actualStopM);
  const errorM = guessM - actualM;
  const off = Math.abs(errorM);

  const verdict: GuessVerdict =
    off <= Math.max(CLOSE_MIN_M, actualM * CLOSE_FRACTION) ? "close" : errorM < 0 ? "short" : "long";
  const tail = verdict === "close" ? "close." : `${off} m ${verdict}.`;

  return { guessM, actualM, errorM, verdict, text: `you guessed ${guessM} m. it took ${actualM} m. ${tail}` };
}
