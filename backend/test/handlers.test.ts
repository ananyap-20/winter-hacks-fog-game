import assert from "node:assert/strict";
import { test } from "node:test";
import { handler as corridorsHandler } from "../src/handlers/corridors.ts";
import { handler as debriefHandler } from "../src/handlers/debrief.ts";
import { makeHandler as makePlan } from "../src/handlers/plan.ts";
import { makeHandler as makeRefresh } from "../src/handlers/refresh.ts";
import { makeHandler as makeRun } from "../src/handlers/run.ts";
import { makeHandler as makeStats } from "../src/handlers/stats.ts";
import { MAX_BODY_BYTES } from "../src/http.ts";
import { FORECAST_TTL_S, RUN_TTL_S } from "../src/storage.ts";
import { FAKE_VISIBILITY, NOW_MS, makeDeps, makeEvent, parse, validRun } from "./helpers.ts";

const ORIGIN = "http://localhost:5173";

function assertCors(res: { headers?: Record<string, unknown> }) {
  assert.equal(res.headers?.["Access-Control-Allow-Origin"], ORIGIN);
  assert.ok(res.headers?.["Access-Control-Allow-Methods"]);
  assert.equal(res.headers?.["Content-Type"], "application/json");
}

function assertJsonError(res: { statusCode?: number; body?: string }, status: number, code: string) {
  assert.equal(res.statusCode, status);
  const body = parse(res);
  assert.deepEqual(Object.keys(body).sort(), ["error", "message"]);
  assert.equal(body.error, code);
  assert.doesNotMatch(res.body ?? "", /\bat .*\(.*:\d+:\d+\)|node_modules|stack/i, "no stack trace");
}

// ---- GET /corridors ----

test("GET /corridors lists the corridor, with CORS headers", async () => {
  const res = await corridorsHandler(makeEvent("GET", { origin: ORIGIN }));
  assert.equal(res.statusCode, 200);
  assertCors(res);
  const body = parse(res);
  assert.equal(body.corridors[0].id, "delhi-karnal");
  assert.equal(body.corridors[0].points.length, 6);
  assert.equal("illustrativeVisibilityM" in body.corridors[0], false);
});

test("CORS: another origin is not echoed back", async () => {
  const res = await corridorsHandler(makeEvent("GET", { origin: "https://evil.example" }));
  assert.equal(res.headers?.["Access-Control-Allow-Origin"], ORIGIN);
});

test("OPTIONS answers 204 with CORS headers", async () => {
  const res = await corridorsHandler(makeEvent("OPTIONS", { origin: ORIGIN }));
  assert.equal(res.statusCode, 204);
  assert.equal(res.headers?.["Access-Control-Allow-Origin"], ORIGIN);
  assert.ok(res.headers?.["Access-Control-Allow-Headers"]);
});

test("wrong method is a JSON 405", async () => {
  const res = await corridorsHandler(makeEvent("POST", { body: {} }));
  assertJsonError(res, 405, "method_not_allowed");
  assert.ok(res.headers?.["Access-Control-Allow-Origin"]);
});

// ---- POST /plan ----

test("POST /plan fetches Open-Meteo once, caches it and uses its numbers", async () => {
  const { storage, meteo, getDeps } = makeDeps();
  const plan = makePlan(getDeps);
  const res = await plan(makeEvent("POST", { origin: ORIGIN, body: { corridor: "delhi-karnal", departISO: "2026-12-19T23:10:00+05:30" } }));
  assert.equal(res.statusCode, 200);
  assertCors(res);
  const body = parse(res);
  assert.equal(body.source, "open-meteo");
  assert.equal(body.corridor, "delhi-karnal");
  assert.deepEqual(
    body.segments.map((s: { visibilityM: number }) => s.visibilityM),
    FAKE_VISIBILITY,
  );
  assert.equal(body.forecastFetchedAtISO, new Date(NOW_MS).toISOString());
  assert.equal(meteo.calls.length, 1);
  assert.ok(storage.forecasts.has("delhi-karnal"));

  // The one request asked for all six places at once, in unix time, for visibility.
  const url = new URL(meteo.calls[0] as string);
  assert.equal(url.searchParams.get("latitude")?.split(",").length, 6);
  assert.equal(url.searchParams.get("longitude")?.split(",").length, 6);
  assert.equal(url.searchParams.get("hourly"), "visibility");
  assert.equal(url.searchParams.get("timeformat"), "unixtime");

  // A second request inside 3 hours is answered from the cache.
  await plan(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  assert.equal(meteo.calls.length, 1);
});

test("POST /plan: a segment with a negative gap can stop in time, positive can't", async () => {
  const { getDeps } = makeDeps();
  const res = await makePlan(getDeps)(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  for (const s of parse(res).segments) assert.equal(s.gapM > 0, s.visibilityM < 69);
});

test("POST /plan: after 3 hours it fetches again", async () => {
  const { meteo, getDeps, deps } = makeDeps();
  const plan = makePlan(getDeps);
  await plan(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  deps.nowMs = () => NOW_MS + (FORECAST_TTL_S + 60) * 1000;
  await plan(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  assert.equal(meteo.calls.length, 2);
});

test("POST /plan: Open-Meteo down, but an old copy exists, so serve it as stale", async () => {
  const { meteo, getDeps, deps } = makeDeps();
  const plan = makePlan(getDeps);
  await plan(makeEvent("POST", { body: { corridor: "delhi-karnal" } })); // fills the cache
  deps.nowMs = () => NOW_MS + 5 * 3600 * 1000;
  meteo.failWith = { status: 503 };
  const res = await plan(makeEvent("POST", { body: { corridor: "delhi-karnal", departISO: "2026-12-19T23:10:00+05:30" } }));
  assert.equal(res.statusCode, 200);
  const body = parse(res);
  assert.equal(body.source, "open-meteo-stale");
  assert.deepEqual(
    body.segments.map((s: { visibilityM: number }) => s.visibilityM),
    FAKE_VISIBILITY,
  );
});

test("POST /plan: Open-Meteo throws and nothing is cached, so illustrative numbers, and it says so", async () => {
  const { meteo, getDeps } = makeDeps();
  meteo.failWith = { throws: true };
  const res = await makePlan(getDeps)(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  assert.equal(res.statusCode, 200);
  const body = parse(res);
  assert.equal(body.source, "illustrative");
  assert.equal(body.forecastFetchedAtISO, null);
  assert.equal(body.segments.length, 6);
});

test("POST /plan: a departure the forecast doesn't reach is illustrative", async () => {
  const { getDeps } = makeDeps();
  const res = await makePlan(getDeps)(makeEvent("POST", { body: { corridor: "delhi-karnal", departISO: "2027-03-01T05:00:00+05:30" } }));
  assert.equal(parse(res).source, "illustrative");
});

test("POST /plan: garbage back from Open-Meteo is treated as a failed fetch", async () => {
  const { getDeps } = makeDeps({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) }) });
  const res = await makePlan(getDeps)(makeEvent("POST", { body: { corridor: "delhi-karnal" } }));
  assert.equal(parse(res).source, "illustrative");
});

test("POST /plan rejects bad input with JSON errors", async () => {
  const { getDeps } = makeDeps();
  const plan = makePlan(getDeps);
  assertJsonError(await plan(makeEvent("POST", { body: { corridor: "nowhere" } })), 400, "bad_request");
  assertJsonError(await plan(makeEvent("POST", { body: { corridor: "delhi-karnal", speed: 90 } })), 400, "bad_request");
  assertJsonError(await plan(makeEvent("POST", { body: {} })), 400, "bad_request");
});

// ---- POST /run ----

test("POST /run stores the run and bumps the counters", async () => {
  const { storage, getDeps } = makeDeps();
  const res = await makeRun(getDeps)(makeEvent("POST", { origin: ORIGIN, body: validRun() }));
  assert.equal(res.statusCode, 201);
  assertCors(res);
  assert.deepEqual(parse(res), { ok: true });

  assert.equal(storage.runs.length, 1);
  const stored = storage.runs[0];
  assert.equal(stored?.runId, "run-1");
  assert.equal(stored?.expiresAtS, Math.floor(NOW_MS / 1000) + RUN_TTL_S);
  assert.deepEqual(stored?.run, validRun());
  assert.deepEqual(storage.counters, { runs: 1, firstRuns: 1, secondRuns: 0, tooShort: 1, errSumFirstM: 22, errSumSecondM: 0 });
});

test("POST /run: a guess that was too long doesn't count as too short", async () => {
  const { storage, getDeps } = makeDeps();
  await makeRun(getDeps)(makeEvent("POST", { body: validRun({ drive: "second", guessM: 80, actualStopM: 50 }) }));
  assert.deepEqual(storage.counters, { runs: 1, firstRuns: 0, secondRuns: 1, tooShort: 0, errSumFirstM: 0, errSumSecondM: 30 });
});

test("POST /run: exactly what the sim sends is accepted", async () => {
  // Same fields as SimRunSummary in src/drive/runLog.ts, with the player's guess skipped for the second drive.
  const { storage, getDeps } = makeDeps();
  const sim = {
    corridor: "delhi-karnal",
    vehicle: "car",
    roadCondition: "dry",
    guessM: 55,
    actualStopM: 48,
    measuredReactionTimeS: null,
    speedSamples: [
      { t: 0, kmh: 0 },
      { t: 30, kmh: 70 },
    ],
    beamSeconds: { low: 120, high: 4 },
    phoneGlances: 0,
    brakeEvent: { km: 12.3, speedKmh: 70, visibilityM: 60, stoppedInTime: true, marginM: 11.4 },
    drive: "second",
    fogLampSeconds: 20,
  };
  const res = await makeRun(getDeps)(makeEvent("POST", { body: sim }));
  assert.equal(res.statusCode, 201);
  assert.deepEqual(storage.runs[0]?.run, sim);
  assert.deepEqual(storage.counters, { runs: 1, firstRuns: 0, secondRuns: 1, tooShort: 0, errSumFirstM: 0, errSumSecondM: 7 });
});

test("POST /run: a skipped guess is stored but not counted", async () => {
  const { storage, getDeps } = makeDeps();
  const res = await makeRun(getDeps)(makeEvent("POST", { body: validRun({ guessM: null }) }));
  assert.equal(res.statusCode, 201);
  assert.equal(storage.runs.length, 1);
  assert.equal(storage.counters, null, "nothing was added to the totals");
});

test("POST /run: a drive with no stop is stored but not counted", async () => {
  const { storage, getDeps } = makeDeps();
  const res = await makeRun(getDeps)(makeEvent("POST", { body: validRun({ actualStopM: null, brakeEvent: null }) }));
  assert.equal(res.statusCode, 201);
  assert.equal(storage.runs.length, 1);
  assert.equal(storage.counters, null);
});

test("POST /run refuses the old run shape", async () => {
  const { storage, getDeps } = makeDeps();
  const old = {
    v: 1,
    corridor: "delhi-karnal",
    drive: "first",
    guessStopM: 40,
    actualStopM: 62,
    brakeSpeedKmh: 62,
    visibilityM: 45,
    beam: { lowS: 80, highS: 12, fogS: 30 },
    phoneGlances: 2,
    speedSamplesKmh: [0, 20, 40, 62, 60],
  };
  assertJsonError(await makeRun(getDeps)(makeEvent("POST", { body: old })), 400, "bad_request");
  assert.equal(storage.runs.length, 0);
});

test("POST /run: ten runs at once all get counted", async () => {
  const { storage, getDeps } = makeDeps();
  const run = makeRun(getDeps);
  await Promise.all(Array.from({ length: 10 }, () => run(makeEvent("POST", { body: validRun() }))));
  assert.equal(storage.counters?.runs, 10);
  assert.equal(storage.runs.length, 10);
});

test("POST /run rejects bad runs and stores nothing", async () => {
  const { storage, getDeps } = makeDeps();
  const run = makeRun(getDeps);
  assertJsonError(await run(makeEvent("POST", { body: validRun({ corridor: "nowhere" }) })), 400, "bad_request");
  assertJsonError(await run(makeEvent("POST", { body: validRun({ name: "x" }) })), 400, "bad_request");
  assertJsonError(await run(makeEvent("POST", { body: validRun({ guessM: 0 }) })), 400, "bad_request");
  assertJsonError(await run(makeEvent("POST", { rawBody: "{not json" })), 400, "bad_request");
  assertJsonError(await run(makeEvent("POST", { rawBody: "[1,2]" })), 400, "bad_request");
  assertJsonError(await run(makeEvent("POST", {})), 400, "bad_request");
  assert.equal(storage.runs.length, 0);
  assert.equal(storage.counters, null);
});

test("POST /run rejects a body over 16 KB, even if it's valid JSON", async () => {
  const { storage, getDeps } = makeDeps();
  const big = JSON.stringify({ ...validRun(), pad: "x".repeat(MAX_BODY_BYTES) });
  assertJsonError(await makeRun(getDeps)(makeEvent("POST", { rawBody: big })), 413, "payload_too_large");
  // Also when it arrives base64 encoded
  assertJsonError(await makeRun(getDeps)(makeEvent("POST", { rawBody: big, base64: true })), 413, "payload_too_large");
  assert.equal(storage.runs.length, 0);
});

test("POST /run accepts a base64 body", async () => {
  const { storage, getDeps } = makeDeps();
  const res = await makeRun(getDeps)(makeEvent("POST", { body: validRun(), base64: true }));
  assert.equal(res.statusCode, 201);
  assert.equal(storage.runs.length, 1);
});

test("POST /run with a failing database is a clean 500, no stack trace", async () => {
  const { storage, getDeps } = makeDeps();
  storage.putRun = async () => {
    throw new Error("ProvisionedThroughputExceededException: secret table arn:aws:dynamodb:xyz");
  };
  const original = console.error;
  console.error = () => {};
  try {
    const res = await makeRun(getDeps)(makeEvent("POST", { body: validRun() }));
    assertJsonError(res, 500, "internal");
    assert.doesNotMatch(res.body ?? "", /arn:aws|Provisioned/, "internal details stay out of the response");
    assert.ok(res.headers?.["Access-Control-Allow-Origin"]);
  } finally {
    console.error = original;
  }
});

// ---- POST /debrief ----

test("POST /debrief returns template text and touches no storage", async () => {
  const res = await debriefHandler(makeEvent("POST", { origin: ORIGIN, body: validRun() }));
  assert.equal(res.statusCode, 200);
  assertCors(res);
  const body = parse(res);
  assert.equal(body.source, "template");
  assert.ok(Array.isArray(body.lines) && body.lines.length >= 3);
  const text: string = body.lines.join(" ");
  assert.match(text, /You guessed 40 m\. It took 62 m\. That was 22 m short\./);
  assert.match(text, /at 62 km\/h/i);
  assert.match(text, /phone 2 times/);
  assert.match(text, /High beam was on for 12 s/);
  assert.doesNotMatch(text, /accident|crash|reduce|save lives|safe(r)? driver/i);
});

test("POST /debrief with a clean run stays short and honest", async () => {
  const run = validRun({
    guessM: 60,
    actualStopM: 62,
    phoneGlances: 0,
    beamSeconds: { low: 100, high: 0 },
    fogLampSeconds: 0,
    brakeEvent: { km: 56.3, speedKmh: 62, visibilityM: 200, stoppedInTime: true, marginM: 138 },
  });
  const body = parse(await debriefHandler(makeEvent("POST", { body: run })));
  const text: string = body.lines.join(" ");
  assert.match(text, /That was close\./);
  assert.match(text, /enough room to stop/);
  assert.doesNotMatch(text, /phone|High beam/);
});

test("POST /debrief rejects bad runs", async () => {
  const badEvent = { km: 1, speedKmh: 60, visibilityM: 0, stoppedInTime: true, marginM: 1 };
  assertJsonError(await debriefHandler(makeEvent("POST", { body: validRun({ brakeEvent: badEvent }) })), 400, "bad_request");
});

test("POST /debrief with no guess skips the comparison line", async () => {
  const body = parse(await debriefHandler(makeEvent("POST", { body: validRun({ guessM: null }) })));
  const text: string = body.lines.join(" ");
  assert.doesNotMatch(text, /You guessed/);
  assert.match(text, /at 62 km\/h/i);
});

test("POST /debrief with no guess and no brake event still answers", async () => {
  const run = validRun({ guessM: null, actualStopM: null, brakeEvent: null, phoneGlances: 0, beamSeconds: { low: 5, high: 0 }, fogLampSeconds: 0 });
  const res = await debriefHandler(makeEvent("POST", { body: run }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(parse(res).lines, ["There was no braking in this drive, so there is nothing to compare."]);
});

test("POST /debrief mentions fog lamps and phone glances without a brake event", async () => {
  const run = validRun({ guessM: null, actualStopM: null, brakeEvent: null, fogLampSeconds: 9, phoneGlances: 1 });
  const text: string = parse(await debriefHandler(makeEvent("POST", { body: run }))).lines.join(" ");
  assert.match(text, /Fog lamps were on for 9 s/);
  assert.match(text, /phone 1 time\./);
});

// ---- GET /stats ----

test("GET /stats with no data is null", async () => {
  const { getDeps } = makeDeps();
  const res = await makeStats(getDeps)(makeEvent("GET", { origin: ORIGIN }));
  assert.equal(res.statusCode, 200);
  assertCors(res);
  assert.deepEqual(parse(res), { stats: null });
});

test("GET /stats with one run says '1 run', not an average", async () => {
  const { getDeps } = makeDeps();
  await makeRun(getDeps)(makeEvent("POST", { body: validRun() }));
  const { stats } = parse(await makeStats(getDeps)(makeEvent("GET")));
  assert.equal(stats.runs, 1);
  assert.equal(stats.label, "1 run");
  assert.equal(stats.avgGuessErrorM, null);
  assert.equal(stats.shareTooShort, null);
  assert.equal(stats.byDrive.first.avgGuessErrorM, null);
});

test("GET /stats with several runs: average error, share too short, first vs second", async () => {
  const { getDeps } = makeDeps();
  const run = makeRun(getDeps);
  // first drives: errors 22 (short) and 40 (short); second drives: 5 (long) and 3 (short)
  await run(makeEvent("POST", { body: validRun({ drive: "first", guessM: 40, actualStopM: 62 }) }));
  await run(makeEvent("POST", { body: validRun({ drive: "first", guessM: 20, actualStopM: 60 }) }));
  await run(makeEvent("POST", { body: validRun({ drive: "second", guessM: 55, actualStopM: 50 }) }));
  await run(makeEvent("POST", { body: validRun({ drive: "second", guessM: 47, actualStopM: 50 }) }));
  const { stats } = parse(await makeStats(getDeps)(makeEvent("GET")));
  assert.equal(stats.runs, 4);
  assert.equal(stats.label, null);
  assert.equal(stats.avgGuessErrorM, 17.5); // (22 + 40 + 5 + 3) / 4
  assert.equal(stats.shareTooShort, 0.75); // 3 of 4
  assert.deepEqual(stats.byDrive, {
    first: { runs: 2, avgGuessErrorM: 31 },
    second: { runs: 2, avgGuessErrorM: 4 },
  });
});

// ---- refresh (every 3 hours) ----

test("refresh fetches every corridor and caches it", async () => {
  const { storage, meteo, getDeps } = makeDeps();
  const result = await makeRefresh(getDeps)();
  assert.deepEqual(result, { refreshed: ["delhi-karnal"], failed: [] });
  assert.equal(meteo.calls.length, 1);
  const cached = storage.forecasts.get("delhi-karnal");
  assert.equal(cached?.fetchedAtS, Math.floor(NOW_MS / 1000));
  assert.equal(cached?.points.length, 6);
});

test("refresh keeps the old copy when Open-Meteo is down", async () => {
  const { storage, meteo, getDeps, deps } = makeDeps();
  const refresh = makeRefresh(getDeps);
  await refresh();
  const before = storage.forecasts.get("delhi-karnal");
  deps.nowMs = () => NOW_MS + 4 * 3600 * 1000;
  meteo.failWith = { status: 500 };
  const original = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await refresh(), { refreshed: [], failed: ["delhi-karnal"] });
  } finally {
    console.error = original;
  }
  assert.equal(storage.forecasts.get("delhi-karnal"), before);
});
