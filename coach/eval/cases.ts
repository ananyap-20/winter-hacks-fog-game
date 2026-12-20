// The eval set: drives the coach must handle, and the model outputs the validator must accept or reject.
// Add a case when the coach gets something wrong in real use, so it can't get it wrong again.
import type { RunSummary } from "../../shared/types";

export function makeRun(over: Partial<RunSummary> = {}): RunSummary {
  return {
    corridor: "delhi-karnal",
    vehicle: "car",
    roadCondition: "dry",
    guessM: null,
    actualStopM: null,
    measuredReactionTimeS: null,
    speedSamples: [
      { t: 0, kmh: 0 },
      { t: 10, kmh: 40 },
      { t: 20, kmh: 70 },
    ],
    beamSeconds: { low: 60, high: 0 },
    phoneGlances: 0,
    brakeEvent: null,
    ...over,
  };
}

export interface DrivingCase {
  name: string;
  run: RunSummary;
  // Each regex must match the template debrief. Each `not` must not.
  mustMatch: RegExp[];
  not?: RegExp[];
}

export const CASES: DrivingCase[] = [
  {
    name: "stopped in time with room to spare",
    run: makeRun({
      guessM: 100,
      actualStopM: 66,
      brakeEvent: { km: 62, speedKmh: 50, visibilityM: 80, stoppedInTime: true, marginM: 14 },
    }),
    mustMatch: [/doing 50 km\/h/, /could see 80 m/, /14 m to spare/, /You guessed 100 m/, /calculation says 128 m/],
    not: [/too late/, /more than you could see/],
  },
  {
    name: "did not stop in time",
    run: makeRun({
      guessM: 40,
      actualStopM: 130,
      brakeEvent: { km: 70, speedKmh: 90, visibilityM: 40, stoppedInTime: false, marginM: -22 },
    }),
    mustMatch: [/doing 90 km\/h/, /could see 40 m/, /22 m more than you could see/, /fastest speed that stops inside 40 m/],
    not: [/to spare/],
  },
  {
    name: "no stop needed, no guess",
    run: makeRun(),
    mustMatch: [/Nothing forced you to brake hard/],
    not: [/guessed/],
  },
  {
    name: "guess skipped",
    run: makeRun({ brakeEvent: { km: 30, speedKmh: 60, visibilityM: 60, stoppedInTime: true, marginM: 3 } }),
    mustMatch: [/3 m to spare/],
    not: [/guessed/],
  },
  {
    name: "guess close to the calculation",
    run: makeRun({ guessM: 130 }),
    mustMatch: [/You guessed 130 m/, /close/],
  },
  {
    name: "guess far too short, no stop to compare",
    run: makeRun({ guessM: 30 }),
    mustMatch: [/You guessed 30 m/, /shorter than the calculation/],
  },
  {
    name: "phone glances at speed",
    run: makeRun({
      phoneGlances: 3,
      brakeEvent: { km: 80, speedKmh: 72, visibilityM: 50, stoppedInTime: false, marginM: -10 },
    }),
    mustMatch: [/phone 3 times/, /20 m a second/],
    not: [/\bfault\b/i],
  },
  {
    name: "one phone glance",
    run: makeRun({ phoneGlances: 1 }),
    mustMatch: [/phone once/],
  },
  {
    name: "high beam in fog",
    run: makeRun({ beamSeconds: { low: 10, high: 25 } }),
    mustMatch: [/High beam was on for 25 s/, /low beam/],
  },
  {
    name: "measured reaction time is used",
    run: makeRun({
      measuredReactionTimeS: 1.2,
      brakeEvent: { km: 10, speedKmh: 60, visibilityM: 50, stoppedInTime: true, marginM: 9 },
    }),
    mustMatch: [/1\.2 s/, /From 60 km\/h it takes about \d+ m/],
  },
  {
    name: "wet truck, slow, thick fog",
    run: makeRun({
      vehicle: "truck",
      roadCondition: "wet",
      brakeEvent: { km: 99, speedKmh: 25, visibilityM: 12, stoppedInTime: true, marginM: 1 },
    }),
    mustMatch: [/doing 25 km\/h/, /could see 12 m/, /1 m to spare/],
  },
  {
    name: "already at the safe speed",
    run: makeRun({ brakeEvent: { km: 5, speedKmh: 20, visibilityM: 100, stoppedInTime: true, marginM: 60 } }),
    mustMatch: [/at or under the \d+ km\/h/],
    not: [/fastest speed that stops/],
  },
  {
    name: "everything at once still stays short",
    run: makeRun({
      guessM: 90,
      actualStopM: 100,
      measuredReactionTimeS: 1.8,
      phoneGlances: 5,
      beamSeconds: { low: 5, high: 40 },
      brakeEvent: { km: 44, speedKmh: 85, visibilityM: 45, stoppedInTime: false, marginM: -15 },
    }),
    mustMatch: [/doing 85 km\/h/, /phone 5 times/],
  },
];

// Things a model might write. The validator must reject all of these...
export const BAD_OUTPUTS: { name: string; text: string }[] = [
  { name: "a number that is not in the facts", text: "You were doing 50 km/h and it takes 999 m to stop." },
  { name: "a made-up reaction distance", text: "At 50 km/h you travel 41 m before the brakes go on." },
  { name: "claims to prevent accidents", text: "Slowing down like this can reduce accidents on foggy roads." },
  { name: "says it would have prevented crashes", text: "Driving at 38 km/h would prevent crashes in fog." },
  { name: "speculates about injury", text: "At that speed you could have been killed." },
  { name: "speculates about survival", text: "You would not have survived that impact." },
  { name: "mentions death", text: "Fog is a leading cause of death on this road." },
  { name: "blames the player", text: "It was your fault for looking at the phone." },
  { name: "scolds", text: "You were reckless and careless." },
  { name: "lectures with a rule", text: "You must always brake early in fog." },
  { name: "praises speed", text: "Great speed, you really drove fast." },
  { name: "claims to teach skill", text: "This game teaches you to drive better." },
  { name: "claims a true story", text: "This is based on a true story." },
  { name: "a time that is not in the facts", text: "You set off at 23:45." },
  { name: "empty", text: "   " },
  { name: "far too long", text: "You could see 80 m. ".repeat(60) },
  { name: "too many sentences", text: Array.from({ length: 9 }, () => "It took 14 m.").join(" ") },
];
