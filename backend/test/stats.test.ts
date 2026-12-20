import assert from "node:assert/strict";
import { test } from "node:test";
import { compareGuess, showRunResult } from "../../src/stats/index.ts";
import { RUN_RESULT_STYLE } from "../../src/stats/show.ts";
import { toStats } from "../src/stats.ts";
import { typedRun } from "./helpers.ts";

test("compareGuess: too short", () => {
  const c = compareGuess({ guessStopM: 40, actualStopM: 62 });
  assert.equal(c.verdict, "short");
  assert.equal(c.errorM, -22);
  assert.equal(c.text, "you guessed 40 m. it took 62 m. 22 m short.");
});

test("compareGuess: too long", () => {
  const c = compareGuess({ guessStopM: 90, actualStopM: 60 });
  assert.equal(c.verdict, "long");
  assert.equal(c.errorM, 30);
  assert.equal(c.text, "you guessed 90 m. it took 60 m. 30 m long.");
});

test("compareGuess: close means within 10% or 5 m", () => {
  assert.equal(compareGuess({ guessStopM: 58, actualStopM: 62 }).verdict, "close");
  assert.equal(compareGuess({ guessStopM: 100, actualStopM: 108 }).verdict, "close"); // 8 m is under 10%
  assert.equal(compareGuess({ guessStopM: 3, actualStopM: 7 }).verdict, "close"); // 4 m, under 5 m
  assert.equal(compareGuess({ guessStopM: 40, actualStopM: 62 }).verdict, "short");
  assert.equal(compareGuess({ guessStopM: 62, actualStopM: 62 }).text, "you guessed 62 m. it took 62 m. close.");
});

test("compareGuess rounds, and doesn't touch what it was given", () => {
  const input = { guessStopM: 40.4, actualStopM: 61.6 };
  const c = compareGuess(input);
  assert.deepEqual(input, { guessStopM: 40.4, actualStopM: 61.6 });
  assert.equal(c.guessM, 40);
  assert.equal(c.actualM, 62);
});

test("the on-screen text says 'guesses', has no emoji, and no accident claims", () => {
  for (const [g, a] of [
    [40, 62],
    [90, 60],
    [62, 62],
  ] as const) {
    const text = compareGuess({ guessStopM: g, actualStopM: a }).text;
    assert.match(text, /guessed/);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(text, /accident|crash|save/i);
  }
});

function fakeDiv() {
  return { style: { cssText: "" }, textContent: null as string | null };
}

test("showRunResult fills the div with small grey monospace text in the game's look", () => {
  const div = fakeDiv();
  showRunResult(div, typedRun());
  assert.equal(div.style.cssText, RUN_RESULT_STYLE);
  for (const part of ["monospace", "14px", "#cfd3d6", "text-shadow"]) assert.ok(div.style.cssText.includes(part), part);
  assert.doesNotMatch(div.style.cssText, /background|border|gradient/);
  assert.equal(
    div.textContent,
    "you guessed 40 m. it took 62 m. 22 m short.\nyou could see about 45 m. that is less than it took to stop.",
  );
});

test("showRunResult: enough room to see", () => {
  const div = fakeDiv();
  showRunResult(div, typedRun({ brakeEvent: { km: 56.3, speedKmh: 62, visibilityM: 200, stoppedInTime: true, marginM: 138 } }));
  assert.equal(div.textContent?.split("\n")[1], "you could see about 200 m.");
});

test("showRunResult works on a real-shaped element and replaces earlier text", () => {
  const div = fakeDiv();
  div.textContent = "old";
  showRunResult(div, typedRun({ guessM: 62 }));
  assert.match(div.textContent ?? "", /^you guessed 62 m/);
});

test("showRunResult: no guess, or no stop, leaves nothing to show", () => {
  const div = fakeDiv();
  div.textContent = "old";
  showRunResult(div, typedRun({ guessM: null }));
  assert.equal(div.textContent, "");
  showRunResult(div, typedRun({ actualStopM: null }));
  assert.equal(div.textContent, "");
});

test("showRunResult: no brake event means only the guess line", () => {
  const div = fakeDiv();
  showRunResult(div, typedRun({ brakeEvent: null }));
  assert.equal(div.textContent, "you guessed 40 m. it took 62 m. 22 m short.");
});

// ---- the counters behind GET /stats ----

test("toStats: no counters, or zero runs, is null", () => {
  assert.equal(toStats(null), null);
  assert.equal(toStats({ runs: 0, firstRuns: 0, secondRuns: 0, tooShort: 0, errSumFirstM: 0, errSumSecondM: 0 }), null);
});

test("toStats: one run is labelled '1 run' and has no average", () => {
  const s = toStats({ runs: 1, firstRuns: 1, secondRuns: 0, tooShort: 1, errSumFirstM: 22, errSumSecondM: 0 });
  assert.equal(s?.label, "1 run");
  assert.equal(s?.avgGuessErrorM, null);
  assert.equal(s?.shareTooShort, null);
});

test("toStats: two runs is the first time there's an average", () => {
  const s = toStats({ runs: 2, firstRuns: 1, secondRuns: 1, tooShort: 1, errSumFirstM: 20, errSumSecondM: 10 });
  assert.equal(s?.label, null);
  assert.equal(s?.avgGuessErrorM, 15);
  assert.equal(s?.shareTooShort, 0.5);
  // each drive has only one run, so no per-drive average yet
  assert.equal(s?.byDrive.first.avgGuessErrorM, null);
  assert.equal(s?.byDrive.second.avgGuessErrorM, null);
});
