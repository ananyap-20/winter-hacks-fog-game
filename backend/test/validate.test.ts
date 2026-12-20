import assert from "node:assert/strict";
import { test } from "node:test";
import { HttpError } from "../src/http.ts";
import { validatePlanRequest, validateRunSummary } from "../src/validate.ts";
import { validRun } from "./helpers.ts";

function rejects(input: Record<string, unknown>, match?: RegExp) {
  assert.throws(
    () => validateRunSummary(input),
    (err) => err instanceof HttpError && err.status === 400 && err.code === "bad_request" && (!match || match.test(err.message)),
  );
}

test("a good run passes and comes back unchanged", () => {
  const run = validRun();
  assert.deepEqual(validateRunSummary(run), run);
});

test("unknown corridor", () => rejects(validRun({ corridor: "mumbai-pune" }), /corridor/i));
test("corridor must be a string", () => rejects(validRun({ corridor: 5 })));
test("a corridor named like an object property", () => rejects(validRun({ corridor: "constructor" })));
test("drive must be first or second", () => rejects(validRun({ drive: "third" })));
test("vehicle must be car, truck or twoWheeler", () => {
  for (const vehicle of ["car", "truck", "twoWheeler"]) validateRunSummary(validRun({ vehicle }));
  rejects(validRun({ vehicle: "bus" }), /vehicle/);
  rejects(validRun({ vehicle: 1 }));
});
test("roadCondition must be dry or wet", () => {
  validateRunSummary(validRun({ roadCondition: "wet" }));
  rejects(validRun({ roadCondition: "icy" }), /roadCondition/);
});
test("the old v field is no longer part of a run", () => rejects(validRun({ v: 1 }), /unknown field/));
test("the old field names are refused, not quietly accepted", () => {
  rejects(validRun({ guessStopM: 40 }), /unknown field/);
  rejects(validRun({ speedSamplesKmh: [1] }), /unknown field/);
  rejects(validRun({ beam: { lowS: 1, highS: 1, fogS: 1 } }), /unknown field/);
});

test("extra top-level field", () => rejects(validRun({ name: "Kabir" }), /unknown field/));
test("extra field inside beamSeconds", () => rejects(validRun({ beamSeconds: { low: 1, high: 1, extra: 1 } }), /unknown field/));
test("extra field inside a speed sample", () => rejects(validRun({ speedSamples: [{ t: 0, kmh: 1, id: "x" }] }), /unknown field/));
test("extra field inside brakeEvent", () => {
  rejects(validRun({ brakeEvent: { km: 1, speedKmh: 1, visibilityM: 1, stoppedInTime: true, marginM: 1, who: "x" } }), /unknown field/);
});
test("an own __proto__ key is an extra field", () => {
  rejects(JSON.parse('{"__proto__": {"x": 1}}'));
  rejects({ ...validRun(), ...JSON.parse('{"__proto__": 1}') });
});
test("a missing field", () => {
  const run = validRun();
  delete run["phoneGlances"];
  rejects(run, /missing/);
});
test("a missing drive or fogLampSeconds is refused", () => {
  for (const key of ["drive", "fogLampSeconds"]) {
    const run = validRun();
    delete run[key];
    rejects(run, /missing/);
  }
});

for (const key of ["guessM", "actualStopM"]) {
  test(`${key} below 1`, () => rejects(validRun({ [key]: 0.5 })));
  test(`${key} above 500`, () => rejects(validRun({ [key]: 501 })));
  test(`${key} at the limits is fine`, () => {
    validateRunSummary(validRun({ [key]: 1 }));
    validateRunSummary(validRun({ [key]: 500 }));
  });
  test(`${key} must be a number or null`, () => {
    rejects(validRun({ [key]: "40" }));
    rejects(validRun({ [key]: undefined }), /missing|number/);
    assert.equal(validateRunSummary(validRun({ [key]: null }))[key as "guessM" | "actualStopM"], null);
  });
}

test("measuredReactionTimeS is a number from 0 to 10, or null", () => {
  validateRunSummary(validRun({ measuredReactionTimeS: null }));
  validateRunSummary(validRun({ measuredReactionTimeS: 0 }));
  validateRunSummary(validRun({ measuredReactionTimeS: 10 }));
  rejects(validRun({ measuredReactionTimeS: -0.1 }));
  rejects(validRun({ measuredReactionTimeS: 10.1 }));
  rejects(validRun({ measuredReactionTimeS: "1.2" }));
});

const event = (over: Record<string, unknown> = {}) => ({
  km: 56.3,
  speedKmh: 62,
  visibilityM: 45,
  stoppedInTime: false,
  marginM: -17.5,
  ...over,
});

test("brakeEvent can be null, and is checked when it is there", () => {
  validateRunSummary(validRun({ brakeEvent: null }));
  rejects(validRun({ brakeEvent: [] }));
  rejects(validRun({ brakeEvent: { km: 1 } }), /missing|number/);
  rejects(validRun({ brakeEvent: event({ stoppedInTime: "yes" }) }), /stoppedInTime/);
  rejects(validRun({ brakeEvent: event({ km: -1 }) }));
  rejects(validRun({ brakeEvent: event({ marginM: 5001 }) }));
});

test("brake event speed outside 0-200", () => {
  rejects(validRun({ brakeEvent: event({ speedKmh: -1 }) }));
  rejects(validRun({ brakeEvent: event({ speedKmh: 201 }) }));
  validateRunSummary(validRun({ brakeEvent: event({ speedKmh: 0 }) }));
  validateRunSummary(validRun({ brakeEvent: event({ speedKmh: 200 }) }));
});

test("brake event visibility outside 1-50000", () => {
  rejects(validRun({ brakeEvent: event({ visibilityM: 0 }) }));
  rejects(validRun({ brakeEvent: event({ visibilityM: 50001 }) }));
  validateRunSummary(validRun({ brakeEvent: event({ visibilityM: 50000 }) }));
});

test("speed samples are { t, kmh } with kmh 0-200 and t 0-86400", () => {
  rejects(validRun({ speedSamples: [{ t: 0, kmh: 10 }, { t: 1, kmh: 250 }] }), /speedSamples\[1\]\.kmh/);
  rejects(validRun({ speedSamples: [{ t: 0, kmh: -5 }] }));
  rejects(validRun({ speedSamples: [{ t: -1, kmh: 5 }] }));
  rejects(validRun({ speedSamples: [{ t: 86401, kmh: 5 }] }));
  rejects(validRun({ speedSamples: [10, 20] }), /speedSamples\[0\]/); // the old plain-number list
  rejects(validRun({ speedSamples: "fast" }));
  validateRunSummary(validRun({ speedSamples: [] }));
});

test("phoneGlances must be a whole number 0-100", () => {
  rejects(validRun({ phoneGlances: 1.5 }));
  rejects(validRun({ phoneGlances: -1 }));
  rejects(validRun({ phoneGlances: 101 }));
  validateRunSummary(validRun({ phoneGlances: 0 }));
  validateRunSummary(validRun({ phoneGlances: 100 }));
});

test("more than 600 speed samples", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i, kmh: 10 }));
  rejects(validRun({ speedSamples: many(601) }), /600/);
  validateRunSummary(validRun({ speedSamples: many(600) }));
});

test("NaN and Infinity are not numbers we accept", () => {
  rejects(validRun({ guessM: Number.NaN }));
  rejects(validRun({ brakeEvent: event({ visibilityM: Number.POSITIVE_INFINITY }) }));
});

test("beamSeconds must be an object of numbers", () => {
  rejects(validRun({ beamSeconds: [] }));
  rejects(validRun({ beamSeconds: null }));
  rejects(validRun({ beamSeconds: { low: "1", high: 1 } }));
  rejects(validRun({ beamSeconds: { low: -1, high: 1 } }));
  rejects(validRun({ beamSeconds: { low: 1 } }));
});

test("fogLampSeconds is a number from 0 to a day", () => {
  validateRunSummary(validRun({ fogLampSeconds: 0 }));
  rejects(validRun({ fogLampSeconds: -1 }));
  rejects(validRun({ fogLampSeconds: 86401 }));
  rejects(validRun({ fogLampSeconds: "3" }));
});

test("plan request: known corridor, optional departure", () => {
  assert.deepEqual(validatePlanRequest({ corridor: "delhi-karnal" }), { corridor: "delhi-karnal" });
  assert.deepEqual(validatePlanRequest({ corridor: "delhi-karnal", departISO: "2026-12-19T23:10:00+05:30" }), {
    corridor: "delhi-karnal",
    departISO: "2026-12-19T23:10:00+05:30",
  });
  assert.throws(() => validatePlanRequest({ corridor: "nope" }), HttpError);
  assert.throws(() => validatePlanRequest({ corridor: "delhi-karnal", extra: 1 }), HttpError);
  assert.throws(() => validatePlanRequest({ corridor: "delhi-karnal", departISO: "tomorrow" }), HttpError);
  assert.throws(() => validatePlanRequest({ corridor: "delhi-karnal", departISO: "2026-12-19T23:10:00" }), HttpError); // no zone
  assert.throws(() => validatePlanRequest({ corridor: "delhi-karnal", departISO: 12 }), HttpError);
});
