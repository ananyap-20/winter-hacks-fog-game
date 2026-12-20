// The debrief written without a model. It is the fallback, and also the reference the eval holds models to.
// Every number comes straight from the facts, so it can never contradict the calculation. Plain, warm,
// no blame, no rules, nothing about accidents.
import { collectFacts, type Facts } from "./facts";
import { MAX_CHARS, MAX_SENTENCES } from "./validate";
import type { CoachContext } from "./types";

interface Line {
  text: string;
  sentences: number;
}

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

export function templateLines(f: Facts): Line[] {
  const lines: Line[] = [];
  const b = f.brake;

  if (b) {
    lines.push({
      text: `Something appeared when you were doing ${b.speedKmh} km/h and you could see ${b.visibilityM} m.`,
      sentences: 1,
    });
    const outcome = b.stoppedInTime
      ? b.marginM > 0
        ? `You stopped with ${b.marginM} m to spare.`
        : "You stopped just in time."
      : `It took ${b.wentPastM} m more than you could see.`;
    lines.push({
      text: `From ${b.speedKmh} km/h it takes about ${b.stoppingM} m to stop: ${b.reactionM} m before the brakes go on, then ${b.brakingM} m braking. ${outcome}`,
      sentences: 2,
    });
    lines.push({
      text:
        b.safeSpeedKmh < b.speedKmh
          ? `The fastest speed that stops inside ${b.visibilityM} m is about ${b.safeSpeedKmh} km/h.`
          : `Your speed was at or under the ${b.safeSpeedKmh} km/h that stops inside ${b.visibilityM} m.`,
      sentences: 1,
    });
  } else {
    lines.push({ text: "Nothing forced you to brake hard this time.", sentences: 1 });
  }

  if (f.guessM !== null) {
    const closeEnough = f.guessOffM !== null && Math.abs(f.guessOffM) <= 5;
    // The verdict compares the guess with the calculation at the speed the guess was asked at, so this
    // sentence quotes that same calculation (not the stop at the speed actually driven, which differs).
    const compare = `You guessed ${f.guessM} m to stop from ${f.guessSpeedKmh} km/h before driving, and the calculation says ${f.calculatedAtGuessSpeedM} m.`;
    const verdict = closeEnough
      ? "That is close."
      : f.guessOffM! > 0
        ? `You guessed ${f.guessDiffM} m further than the calculation, which is the safe side.`
        : `You guessed ${f.guessDiffM} m shorter than the calculation.`;
    lines.push({ text: `${compare} ${verdict}`, sentences: 2 });
  }

  if (f.phoneGlances > 0) {
    lines.push({
      text: b
        ? `You looked at the phone ${times(f.phoneGlances)}, and at ${b.metresPerSecond} m a second each second of looking is ${b.metresPerSecond} m of road you can't see.`
        : `You looked at the phone ${times(f.phoneGlances)}, and the road keeps coming while you look.`,
      sentences: 1,
    });
  }

  if (f.highBeamS >= 5) {
    lines.push({
      text: `High beam was on for ${f.highBeamS} s, and in fog it lights the fog itself, so low beam usually shows more of the road.`,
      sentences: 1,
    });
  }

  if (f.reactionMeasured) {
    lines.push({ text: `The calculation used your own reaction time from the test, ${f.reactionTimeS} s.`, sentences: 1 });
  }
  return lines;
}

// Keep the first lines that fit the length limits, so a long drive can't produce a long debrief.
export function fit(lines: Line[]): string[] {
  const out: string[] = [];
  let sentences = 0;
  let chars = 0;
  for (const l of lines) {
    if (out.length > 0 && (sentences + l.sentences > MAX_SENTENCES || chars + l.text.length + 1 > MAX_CHARS)) continue;
    out.push(l.text);
    sentences += l.sentences;
    chars += l.text.length + 1;
  }
  return out;
}

export function templateDebrief(ctx: CoachContext): string[] {
  return fit(templateLines(collectFacts(ctx)));
}
