import { describe, expect, it } from "vitest";
import { CASES, BAD_OUTPUTS, makeRun } from "./eval/cases";
import { bedrockLlm, fromConverse, toConverse, type ConverseInput } from "./bedrock";
import { debrief } from "./debrief";
import { collectFacts } from "./facts";
import { familyFacts, familyMessage, familyTemplate } from "./family";
import { checkFields, parseTripText, parseTripWithModel } from "./intake";
import { chooseReplay, replayRationale, replayTemplate } from "./replay";
import { templateDebrief } from "./template";
import { numbersIn, runTool, stringsIn } from "./tools";
import type { Block, CoachContext, Llm, LlmRequest, LlmResponse } from "./types";
import { MAX_CHARS, MAX_SENTENCES, validateText } from "./validate";
import { buildPlan } from "../shared/plan";
import { getCorridor } from "../data/corridors";
import type { Forecast } from "../shared/types";

const ctxOf = (run = makeRun()): CoachContext => ({ run, plan: null });
const allowedFor = (ctx: CoachContext) => ({ numbers: numbersIn(collectFacts(ctx)) });

// ---- Scripted models ----

const text = (t: string): LlmResponse => ({ content: [{ type: "text", text: t }], stop: "end_turn" });
const call = (name: string, input: Record<string, unknown> = {}, id = "t1"): LlmResponse => ({
  content: [{ type: "tool_use", id, name, input }],
  stop: "tool_use",
});
function lastToolResult(req: LlmRequest): string {
  const last = req.messages[req.messages.length - 1];
  const r = last.content.find((b): b is Extract<Block, { type: "tool_result" }> => b.type === "tool_result");
  return r?.text ?? "{}";
}
// A model that calls the tool, then writes `write(factsJson)`
function scripted(tool: string, write: (facts: any) => string): Llm {
  return async (req) => (req.messages.length === 1 ? call(tool) : text(write(JSON.parse(lastToolResult(req)))));
}

describe("facts and tools", () => {
  it("works the calculation out with the shared maths", () => {
    const f = collectFacts(ctxOf(makeRun({ brakeEvent: { km: 1, speedKmh: 50, visibilityM: 80, stoppedInTime: true, marginM: 14 } })));
    expect(f.brake).toMatchObject({ speedKmh: 50, visibilityM: 80, marginM: 14, wentPastM: 0 });
    expect(f.brake!.stoppingM).toBe(f.brake!.reactionM + f.brake!.brakingM);
    expect(f.reactionMeasured).toBe(false);
    expect(f.reactionTimeS).toBe(2.5);
  });
  it("uses the measured reaction time when there is one", () => {
    const f = collectFacts(ctxOf(makeRun({ measuredReactionTimeS: 1.2 })));
    expect(f.reactionTimeS).toBe(1.2);
    expect(f.reactionMeasured).toBe(true);
  });
  it("tools answer, and refuse bad input without throwing", () => {
    const ctx = ctxOf();
    expect(runTool(ctx, "stopping_distance", { speedKmh: 60 }).ok).toBe(true);
    expect(runTool(ctx, "safe_speed", { visibilityM: 60 }).ok).toBe(true);
    for (const bad of [{ speedKmh: 999 }, { speedKmh: "fast" }, {}]) expect(runTool(ctx, "stopping_distance", bad).ok).toBe(false);
    expect(runTool(ctx, "safe_speed", { visibilityM: -4 }).ok).toBe(false);
    expect(runTool(ctx, "nope", {}).ok).toBe(false);
  });
  it("collects numbers and times from results", () => {
    expect(numbersIn({ a: 1, b: [2, { c: 3.5 }], d: "x" }).sort()).toEqual([1, 2, 3.5]);
    expect(stringsIn({ a: "leave at 23:30 or 07:05" })).toEqual(["23:30", "07:05"]);
  });
});

describe("validator", () => {
  const allowed = { numbers: [50, 80, 14, 66, 12.5], strings: ["23:30"] };
  it("accepts grounded text, including rounding the way a person writes", () => {
    expect(validateText("You were doing 50 km/h and could see 80 m. You stopped with 14 m to spare.", allowed).ok).toBe(true);
    expect(validateText("The figure was 12.5 s.", allowed).ok).toBe(true);
    expect(validateText("Leave at 23:30.", allowed).ok).toBe(true);
  });
  it("rejects a number off by more than rounding", () => {
    expect(validateText("You were doing 52 km/h.", allowed).ok).toBe(false);
    expect(validateText("The figure was 12.9 s.", allowed).ok).toBe(false);
  });
  it.each(BAD_OUTPUTS)("rejects: $name", ({ text }) => {
    const v = validateText(text, { numbers: [50, 80, 14, 66, 38], strings: [] });
    expect(v.ok).toBe(false);
  });
  it("rejects a full-length text just over the limit", () => {
    expect(validateText("a".repeat(MAX_CHARS + 1), allowed).ok).toBe(false);
    const ok = Array.from({ length: MAX_SENTENCES }, () => "Fine.").join(" ");
    expect(validateText(ok, allowed).ok).toBe(true);
  });
});

describe("template debrief", () => {
  it.each(CASES)("$name", ({ run, mustMatch, not }) => {
    const ctx = ctxOf(run);
    const lines = templateDebrief(ctx);
    const out = lines.join(" ");
    expect(lines.length).toBeGreaterThan(0);
    for (const re of mustMatch) expect(out).toMatch(re);
    for (const re of not ?? []) expect(out).not.toMatch(re);
    // Held to the same standard as a model: grounded, in bounds, short
    const v = validateText(out, allowedFor(ctx));
    expect(v.problems).toEqual([]);
  });
});

describe("debrief with a model", () => {
  const run = CASES[0].run;
  const ctx = ctxOf(run);
  const good: Llm = scripted("get_facts", (f) => `You were doing ${f.brake.speedKmh} km/h and could see ${f.brake.visibilityM} m. You stopped with ${f.brake.marginM} m to spare.`);

  it("uses a grounded model answer", async () => {
    const r = await debrief(ctx, good);
    expect(r.source).toBe("ai");
    expect(r.toolsUsed).toEqual(["get_facts"]);
    expect(r.lines.join(" ")).toContain("50 km/h");
  });
  it("lets the model use the calculation tools too", async () => {
    let step = 0;
    const llm: Llm = async (req) => {
      step++;
      if (step === 1) return call("get_facts");
      if (step === 2) return call("safe_speed", { visibilityM: 80 }, "t2");
      const s = JSON.parse(lastToolResult(req));
      return text(`At 80 m the fastest speed that stops inside is ${s.safeSpeedKmh} km/h.`);
    };
    const r = await debrief(ctx, llm);
    expect(r.source).toBe("ai");
    expect(r.toolsUsed).toEqual(["get_facts", "safe_speed"]);
  });
  it("falls back when there is no model", async () => {
    const r = await debrief(ctx);
    expect(r.source).toBe("template");
    expect(r.lines).toEqual(templateDebrief(ctx));
  });
  const failures: [string, Llm, RegExp][] = [
    ["invents a number", scripted("get_facts", () => "You were doing 50 km/h. It takes 321 m to stop."), /321/],
    ["claims accidents", scripted("get_facts", () => "Going 50 km/h like this can reduce accidents."), /accidents/],
    ["blames", scripted("get_facts", () => "It was your fault, you were doing 50 km/h."), /blames/],
    ["answers without any tool", async () => text("You were doing 50 km/h."), /without calling/],
    ["gets cut off", async () => ({ content: [{ type: "text", text: "You were" }], stop: "max_tokens" }), /cut off/],
    ["never stops calling tools", async () => call("get_facts"), /never answered/],
    ["throws", async () => { throw new Error("Bedrock throttled"); }, /throttled/],
    ["calls an unknown tool then guesses", async (req: LlmRequest) => (req.messages.length === 1 ? call("hack") : text("It took 66 m.")), /without calling/],
    ["cites a number from a failed tool call", async (req: LlmRequest) => (req.messages.length === 1 ? call("stopping_distance", { speedKmh: 999 }) : text("At 999 km/h it takes 5000 m.")), /without calling|not in the facts/],
  ];
  it.each(failures)("falls back to the template when the model %s", async (_n, llm, why) => {
    const r = await debrief(ctx, llm);
    expect(r.source).toBe("template");
    expect(r.lines).toEqual(templateDebrief(ctx));
    expect(r.reason).toMatch(why);
  });
});

describe("family message", () => {
  const corridor = getCorridor("delhi-karnal")!;
  const forecast = (vis: number): Forecast => ({
    source: "open-meteo",
    fetchedAtISO: "2026-12-19T18:00:00Z",
    samples: [0, corridor.lengthKm].flatMap((km) => [0, 12].map((h) => ({ km, timeISO: new Date(Date.parse("2026-12-19T18:00:00Z") + h * 3600e3).toISOString(), visibilityM: vis }))),
  });
  const mk = (vis: number, real = true) => ({
    plan: buildPlan({ corridor, departureISO: "2026-12-19T23:30:00+05:30", vehicle: "car", reactionTimeS: 2.5, roadCondition: "dry", forecast: forecast(vis) }),
    corridor,
    forecastIsReal: real,
  });
  it("says where, when and how long, with the plan's own numbers", () => {
    const input = mk(60);
    const f = familyFacts(input);
    const msg = familyTemplate(input).join(" ");
    expect(msg).toContain("leaving Delhi at 23:30 for Karnal");
    expect(msg).toContain(f.arriveClock);
    expect(msg).toMatch(/fog/);
    expect(msg).toMatch(/message you/);
    expect(validateText(msg, { numbers: numbersIn(f), strings: stringsIn(f).concat([f.departClock, f.arriveClock]) }).problems).toEqual([]);
  });
  it("says the forecast is clear only when it is, and says nothing about weather for made-up numbers", () => {
    expect(familyTemplate(mk(10000)).join(" ")).toMatch(/looks clear/);
    const made = familyTemplate(mk(60, false)).join(" ");
    expect(made).not.toMatch(/fog|forecast|clear/i);
  });
  it("accepts a grounded model rewrite and rejects an ungrounded one", async () => {
    const input = mk(60);
    const f = familyFacts(input);
    const good = await familyMessage(input, scripted("get_trip", (t) => `I'm leaving ${t.from} at ${t.departClock} and should be in ${t.to} by ${t.arriveClock}.`));
    expect(good.source).toBe("ai");
    expect(good.lines.join(" ")).toContain(f.arriveClock);
    const bad = await familyMessage(input, scripted("get_trip", (t) => `I'm leaving ${t.from} at 22:15, it's perfectly safe.`));
    expect(bad.source).toBe("template");
    expect(bad.reason).toMatch(/22:15/);
  });
});

describe("adaptive replay", () => {
  it("falls back to the default ghosts when there was no stop", () => {
    const c = chooseReplay(ctxOf());
    expect(c.adapted).toBe(false);
    expect(c.ghosts.map((g) => g.speedKmh)).toEqual([60, 80, 100]);
  });
  it("shows the player's speed, the safe speed, and at least three ghosts, slowest first", () => {
    const run = makeRun({ brakeEvent: { km: 70, speedKmh: 90, visibilityM: 40, stoppedInTime: false, marginM: -22 } });
    const c = chooseReplay(ctxOf(run));
    const speeds = c.ghosts.map((g) => g.speedKmh);
    expect(c.adapted).toBe(true);
    expect(speeds).toContain(90);
    expect(Math.min(...speeds)).toBeLessThan(45); // about the safe speed for 40 m
    expect(speeds.length).toBeGreaterThanOrEqual(3);
    expect(speeds.length).toBeLessThanOrEqual(4);
    expect([...speeds].sort((a, b) => a - b)).toEqual(speeds);
    expect(new Set(speeds).size).toBe(speeds.length);
    // the slowest ghost stops inside what the player could see, the fastest does not
    expect(c.ghosts[0].stopsInsideSight).toBe(true);
    expect(c.ghosts.at(-1)!.stopsInsideSight).toBe(false);
    for (const g of c.ghosts) expect(g.stopsInsideSight).toBe(g.stoppingM <= 40);
  });
  it("adds a faster ghost when the player was already slow", () => {
    const run = makeRun({ brakeEvent: { km: 5, speedKmh: 20, visibilityM: 100, stoppedInTime: true, marginM: 60 } });
    const speeds = chooseReplay(ctxOf(run)).ghosts.map((g) => g.speedKmh);
    expect(Math.max(...speeds)).toBeGreaterThan(40);
  });
  it("explains itself with grounded numbers", async () => {
    const run = makeRun({ brakeEvent: { km: 70, speedKmh: 90, visibilityM: 40, stoppedInTime: false, marginM: -22 } });
    const ctx = ctxOf(run);
    const r = await replayRationale(ctx);
    const choice = chooseReplay(ctx);
    expect(r.lines.join(" ")).toMatch(/You could see 40 m/);
    expect(validateText(r.lines.join(" "), { numbers: numbersIn(choice) }).problems).toEqual([]);
    for (const k of CASES.map((c) => c.run)) {
      const c = chooseReplay(ctxOf(k));
      const t = replayTemplate(c).join(" ");
      expect(validateText(t, { numbers: numbersIn(c) }).problems).toEqual([]);
    }
  });
  it("takes a model's rationale only if grounded", async () => {
    const run = makeRun({ brakeEvent: { km: 70, speedKmh: 90, visibilityM: 40, stoppedInTime: false, marginM: -22 } });
    const ok = await replayRationale(ctxOf(run), scripted("get_replay", (c) => `You could see ${c.visibilityM} m, and ${c.ghosts[0].speedKmh} km/h stops in ${c.ghosts[0].stoppingM} m.`));
    expect(ok.source).toBe("ai");
    const bad = await replayRationale(ctxOf(run), scripted("get_replay", () => "A ghost at 77 km/h stops in 12 m."));
    expect(bad.source).toBe("template");
  });
});

describe("trip intake", () => {
  const corridors = [
    { id: "delhi-karnal", name: "Delhi to Karnal" },
    { id: "delhi-agra", name: "Delhi to Agra" },
    { id: "ambala-ludhiana", name: "Ambala to Ludhiana" },
  ];
  const NOW = Date.parse("2026-12-19T18:00:00Z"); // Saturday 23:30 in India
  const parse = (t: string) => parseTripText(t, corridors, NOW);

  it("reads a full sentence", () => {
    const r = parse("Delhi to Karnal at 11pm in my car");
    expect(r.fields).toMatchObject({ corridor: "delhi-karnal", vehicle: "car", departureISO: "2026-12-19T23:00:00+05:30" });
    expect(r.missing).toEqual(["roadCondition"]);
  });
  it("reads tomorrow, a bike and rain", () => {
    expect(parse("leaving for Agra tomorrow at 6am on a bike, it's raining").fields).toEqual({
      corridor: "delhi-agra", vehicle: "twoWheeler", roadCondition: "wet", departureISO: "2026-12-20T06:00:00+05:30",
    });
  });
  it("takes the next 5 o'clock when no am or pm is given", () => {
    expect(parse("ambala to ludhiana in my truck at 5").fields).toMatchObject({ corridor: "ambala-ludhiana", vehicle: "truck", departureISO: "2026-12-20T05:00:00+05:30" });
  });
  it("uses the words around a bare hour", () => {
    expect(parse("karnal tonight at 10").fields.departureISO).toBe("2026-12-19T22:00:00+05:30".replace("19T22", "20T22").replace("20T22", "20T22")); // 22:00 has passed: tomorrow
  });
  it("does not guess a road from Delhi alone", () => {
    const r = parse("Delhi at 9pm");
    expect(r.fields.corridor).toBeUndefined();
    expect(r.missing).toContain("corridor");
  });
  it("understands now, midnight and a reaction time", () => {
    expect(parse("leaving now").fields.departureISO).toBe("2026-12-19T23:30:00+05:30");
    expect(parse("agra at midnight").fields.departureISO).toBe("2026-12-20T00:00:00+05:30");
    expect(parse("my reaction time is 1.8 s").fields.reactionTimeS).toBe(1.8);
    expect(parse("my reaction time is 9 s").fields.reactionTimeS).toBeUndefined();
  });
  it("says what is missing for nonsense", () => {
    const r = parse("hello there");
    expect(r.fields).toEqual({});
    expect(r.missing).toEqual(["corridor", "vehicle", "roadCondition", "departureISO"]);
  });
  it("drops invalid fields from a model and keeps valid ones", async () => {
    const llm: Llm = async () => call("set_trip", {
      corridor: "nowhere", vehicle: "tank", roadCondition: "wet", departureISO: "2031-01-01T00:00:00+05:30", reactionTimeS: 12,
    });
    const r = await parseTripWithModel("delhi to karnal at 11pm", corridors, NOW, llm);
    expect(r.source).toBe("ai");
    expect(r.fields).toMatchObject({ corridor: "delhi-karnal", roadCondition: "wet", departureISO: "2026-12-19T23:00:00+05:30" });
    expect(r.fields.vehicle).toBeUndefined();
    expect(r.fields.reactionTimeS).toBeUndefined();
  });
  it("accepts good model fields and survives a failing model", async () => {
    const good = await parseTripWithModel("whatever", corridors, NOW, async () => call("set_trip", { corridor: "delhi-agra", vehicle: "truck", departureISO: "2026-12-20T05:00:00Z" }));
    expect(good.fields).toMatchObject({ corridor: "delhi-agra", vehicle: "truck" });
    expect(good.fields.departureISO).toBe("2026-12-20T10:30:00+05:30");
    const failed = await parseTripWithModel("Delhi to Karnal at 11pm", corridors, NOW, async () => { throw new Error("down"); });
    expect(failed.source).toBe("parser");
    expect(failed.fields.corridor).toBe("delhi-karnal");
    expect(checkFields({ departureISO: "tomorrow" }, corridors, NOW)).toEqual({});
  });
});

describe("Bedrock mapping", () => {
  const req: LlmRequest = {
    system: "sys",
    maxTokens: 123,
    tools: [{ name: "get_facts", description: "d", inputSchema: { type: "object", properties: {} } }],
    messages: [
      { role: "user", content: [{ type: "text", text: "hi" }] },
      { role: "assistant", content: [{ type: "tool_use", id: "a", name: "get_facts", input: {} }] },
      { role: "user", content: [{ type: "tool_result", toolUseId: "a", text: "{}" }] },
    ],
  };
  it("builds a Converse request", () => {
    const c = toConverse(req, "model-x");
    expect(c.modelId).toBe("model-x");
    expect(c.system).toEqual([{ text: "sys" }]);
    expect(c.inferenceConfig.maxTokens).toBe(123);
    expect(c.messages[1].content[0]).toEqual({ toolUse: { toolUseId: "a", name: "get_facts", input: {} } });
    expect(c.messages[2].content[0]).toEqual({ toolResult: { toolUseId: "a", content: [{ text: "{}" }] } });
    expect(c.toolConfig!.tools[0].toolSpec.name).toBe("get_facts");
    expect(toConverse({ ...req, tools: [] }, "m").toolConfig).toBeUndefined();
  });
  it("reads a Converse response", () => {
    const r = fromConverse({
      stopReason: "tool_use",
      output: { message: { content: [{ text: "ok" }, { toolUse: { toolUseId: "z", name: "safe_speed", input: { visibilityM: 5 } } }] } },
    });
    expect(r.stop).toBe("tool_use");
    expect(r.content).toEqual([{ type: "text", text: "ok" }, { type: "tool_use", id: "z", name: "safe_speed", input: { visibilityM: 5 } }]);
    expect(fromConverse({ stopReason: "max_tokens" }).stop).toBe("max_tokens");
    expect(fromConverse({}).content).toEqual([]);
  });
  it("runs a whole debrief through a fake Bedrock", async () => {
    const seen: ConverseInput[] = [];
    const llm = bedrockLlm(async (input) => {
      seen.push(input);
      if (seen.length === 1) return { stopReason: "tool_use", output: { message: { content: [{ toolUse: { toolUseId: "1", name: "get_facts", input: {} } }] } } };
      return { stopReason: "end_turn", output: { message: { content: [{ text: "You were doing 50 km/h and could see 80 m." }] } } };
    }, "fake-model");
    const r = await debrief(ctxOf(CASES[0].run), llm);
    expect(r.source).toBe("ai");
    expect(seen.length).toBe(2);
    expect(seen[1].messages.at(-1)!.content[0]).toHaveProperty("toolResult");
  });
});
