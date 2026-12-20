// The facts of a drive, worked out once with the same maths as the planner. The tools hand these to the
// model, the template reads them directly, and the validator allows a number only if it appears in them.
import { IRC_REACTION_TIME_S, maxSafeSpeedKmh, stoppingBreakdown } from "../shared/stopping";
import type { CoachContext } from "./types";

export const GUESS_SPEED_KMH = 80; // the speed the pre-drive guess is asked at (src/plan/session.ts)

export interface BrakeFacts {
  km: number;
  speedKmh: number;
  visibilityM: number;
  stoppedInTime: boolean;
  marginM: number; // metres to spare when stopped in time, else 0
  wentPastM: number; // metres into the thing when not stopped in time, else 0
  reactionM: number; // at that speed, with this driver's reaction time
  brakingM: number;
  stoppingM: number; // the calculation, from that speed
  safeSpeedKmh: number; // fastest speed that stops inside the visibility
  metresPerSecond: number; // road covered in one second at that speed
}

export interface Facts {
  vehicle: string;
  roadCondition: string;
  reactionTimeS: number;
  reactionMeasured: boolean; // true if from the in-game test, false if IRC's 2.5 s
  guessM: number | null;
  guessSpeedKmh: number;
  calculatedAtGuessSpeedM: number;
  guessOffM: number | null; // guess minus calculation: above 0 = guessed too far
  guessDiffM: number | null; // the same without the sign, for writing "22 m shorter"
  actualStopM: number | null;
  phoneGlances: number;
  lowBeamS: number;
  highBeamS: number;
  maxSpeedKmh: number | null;
  brake: BrakeFacts | null;
}

const round = (n: number) => Math.round(n);

export function collectFacts(ctx: CoachContext): Facts {
  const { run } = ctx;
  const measured = run.measuredReactionTimeS;
  const reactionTimeS = measured ?? ctx.plan?.reactionTimeS ?? IRC_REACTION_TIME_S;
  const opts = { reactionTimeS, condition: run.roadCondition, vehicle: run.vehicle };

  const atGuess = stoppingBreakdown(GUESS_SPEED_KMH, opts).totalM;
  let brake: BrakeFacts | null = null;
  if (run.brakeEvent) {
    const b = run.brakeEvent;
    const calc = stoppingBreakdown(b.speedKmh, opts);
    // The total is the sum of the two rounded parts, so "61 m = 24 m + 37 m" always adds up on screen
    const reactionM = round(calc.reactionM);
    const brakingM = round(calc.brakingM);
    brake = {
      km: round(b.km),
      speedKmh: round(b.speedKmh),
      visibilityM: round(b.visibilityM),
      stoppedInTime: b.stoppedInTime,
      marginM: b.stoppedInTime ? round(Math.abs(b.marginM)) : 0,
      wentPastM: b.stoppedInTime ? 0 : round(Math.abs(b.marginM)),
      reactionM,
      brakingM,
      stoppingM: reactionM + brakingM,
      safeSpeedKmh: Math.floor(maxSafeSpeedKmh(b.visibilityM, opts)),
      metresPerSecond: round(b.speedKmh / 3.6),
    };
  }
  const speeds = run.speedSamples.map((s) => s.kmh);
  return {
    vehicle: run.vehicle,
    roadCondition: run.roadCondition,
    reactionTimeS: Math.round(reactionTimeS * 10) / 10,
    reactionMeasured: measured !== null,
    guessM: run.guessM,
    guessSpeedKmh: GUESS_SPEED_KMH,
    calculatedAtGuessSpeedM: round(atGuess),
    guessOffM: run.guessM === null ? null : round(run.guessM - atGuess),
    guessDiffM: run.guessM === null ? null : Math.abs(round(run.guessM - atGuess)),
    actualStopM: run.actualStopM === null ? null : round(run.actualStopM),
    phoneGlances: run.phoneGlances,
    lowBeamS: round(run.beamSeconds.low),
    highBeamS: round(run.beamSeconds.high),
    maxSpeedKmh: speeds.length ? round(Math.max(...speeds)) : null,
    brake,
  };
}
