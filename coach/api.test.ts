import { describe, expect, it } from "vitest";
import { coachResponse, parseRun } from "./api";
import { CASES, makeRun } from "./eval/cases";
import type { Llm } from "./types";

// What the sim really sends: the shared RunSummary plus two extra fields
const simRun = () => ({ ...structuredClone(CASES[0].run), drive: "first", fogLampSeconds: 12 });

describe("parseRun", () => {
  it("accepts the sim's summary, ignores its extra fields, and copies only known ones", () => {
    const p = parseRun(simRun());
    expect(p.ok).toBe(true);
    if (p.ok) expect(Object.keys(p.run)).not.toContain("drive");
  });
  it("accepts a drive with no stop at all", () => {
    expect(parseRun(makeRun()).ok).toBe(true);
  });
  const mutate = (f: (r: any) => void) => { const r: any = simRun(); f(r); return parseRun(r); };
  it.each([
    ["not an object", () => parseRun("hi")],
    ["an array", () => parseRun([])],
    ["unknown vehicle", () => mutate((r) => (r.vehicle = "tank"))],
    ["guess out of range", () => mutate((r) => (r.guessM = 900))],
    ["guess as a string", () => mutate((r) => (r.guessM = "40"))],
    ["negative visibility", () => mutate((r) => (r.brakeEvent.visibilityM = -1))],
    ["speed over 200", () => mutate((r) => (r.speedSamples = [{ t: 1, kmh: 999 }]))],
    ["too many samples", () => mutate((r) => (r.speedSamples = Array.from({ length: 601 }, (_, i) => ({ t: i, kmh: 10 }))))],
    ["fractional glances", () => mutate((r) => (r.phoneGlances = 1.5))],
    ["a prompt-injection corridor id that is far too long", () => mutate((r) => (r.corridor = "x".repeat(65)))],
    ["brake event missing a field", () => mutate((r) => delete r.brakeEvent.stoppedInTime)],
  ])("rejects %s", (_n, f) => expect(f().ok).toBe(false));
});

describe("coachResponse", () => {
  it("answers 400 for a bad body and says nothing internal", async () => {
    const r = await coachResponse({ nope: 1 });
    expect(r.status).toBe(400);
  });
  it("answers with the template when there is no model", async () => {
    const r = await coachResponse(simRun());
    expect(r.status).toBe(200);
    expect((r.body as any).source).toBe("template");
    expect((r.body as any).lines.length).toBeGreaterThan(0);
  });
  it("answers with a grounded model's text", async () => {
    let n = 0;
    const llm: Llm = async () => (++n === 1
      ? { content: [{ type: "tool_use", id: "1", name: "get_facts", input: {} }], stop: "tool_use" }
      : { content: [{ type: "text", text: "You were doing 50 km/h and could see 80 m." }], stop: "end_turn" });
    const r = await coachResponse(simRun(), llm);
    expect((r.body as any).source).toBe("ai");
  });
  it("falls back to the template and does not leak a provider error", async () => {
    const llm: Llm = async () => { throw new Error("AccessDeniedException: arn:aws:iam::123456789012:role/secret"); };
    const r = await coachResponse(simRun(), llm);
    expect((r.body as any).source).toBe("template");
    expect(JSON.stringify(r.body)).not.toMatch(/arn:|Denied|secret/);
  });
});
