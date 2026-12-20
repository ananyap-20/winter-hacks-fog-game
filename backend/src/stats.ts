import type { RunSummary, Stats } from "../types.ts";
import { emptyCounters, type CounterDelta, type Counters } from "./storage.ts";

// What one run adds to the running totals. The totals are about how good the guesses were, so a run
// with no guess (the player skipped it) or no stop (they never had to brake) adds nothing. The run itself
// is still stored. Callers can tell: `runs` is 0 in the delta.
export function deltaForRun(run: RunSummary): CounterDelta {
  const delta = emptyCounters();
  if (run.guessM === null || run.actualStopM === null) return delta;
  const err = Math.round(Math.abs(run.guessM - run.actualStopM) * 100) / 100;
  delta.runs = 1;
  if (run.drive === "first") {
    delta.firstRuns = 1;
    delta.errSumFirstM = err;
  } else {
    delta.secondRuns = 1;
    delta.errSumSecondM = err;
  }
  if (run.guessM < run.actualStopM) delta.tooShort = 1;
  return delta;
}

function avg(sum: number, n: number): number | null {
  return n >= 2 ? Math.round((sum / n) * 10) / 10 : null;
}

// null when nobody has played. With one run there's nothing to average, so say "1 run" instead.
export function toStats(c: Counters | null): Stats | null {
  if (!c || c.runs <= 0) return null;
  const enough = c.runs >= 2;
  return {
    runs: c.runs,
    label: c.runs === 1 ? "1 run" : null,
    avgGuessErrorM: avg(c.errSumFirstM + c.errSumSecondM, c.runs),
    shareTooShort: enough ? Math.round((c.tooShort / c.runs) * 1000) / 1000 : null,
    byDrive: {
      first: { runs: c.firstRuns, avgGuessErrorM: avg(c.errSumFirstM, c.firstRuns) },
      second: { runs: c.secondRuns, avgGuessErrorM: avg(c.errSumSecondM, c.secondRuns) },
    },
  };
}
