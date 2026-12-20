import { describe, expect, it, vi } from "vitest";
import { CASES } from "../../coach/eval/cases";
import { coachResponseShape } from "./coachShape";
import { getCoachLines, LAST_RUN_KEY, loadLastRun } from "./lastrun";

const run = CASES[0].run;
const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("loadLastRun", () => {
  it("reads a stored sim run, ignoring its extra fields", () => {
    const store = { getItem: (k: string) => (k === LAST_RUN_KEY ? JSON.stringify({ ...run, drive: "first" }) : null) };
    expect(loadLastRun(store)?.brakeEvent?.speedKmh).toBe(50);
  });
  it("returns null for nothing, junk or an invalid run", () => {
    expect(loadLastRun({ getItem: () => null })).toBeNull();
    expect(loadLastRun({ getItem: () => "{nope" })).toBeNull();
    expect(loadLastRun({ getItem: () => JSON.stringify({ ...run, vehicle: "tank" }) })).toBeNull();
    expect(loadLastRun({ getItem: () => { throw new Error("blocked"); } })).toBeNull();
  });
});

describe("coachResponseShape", () => {
  it("accepts a good answer and rejects odd ones", () => {
    expect(coachResponseShape({ source: "ai", lines: ["Hi."] })).toEqual({ source: "ai", lines: ["Hi."] });
    for (const bad of [null, "x", {}, { source: "local", lines: ["a"] }, { source: "ai", lines: [] }, { source: "ai", lines: [1] },
      { source: "ai", lines: ["x".repeat(401)] }, { source: "ai", lines: Array(11).fill("a") }, { source: "ai", lines: [" "] }]) {
      expect(coachResponseShape(bad)).toBeNull();
    }
  });
});

describe("getCoachLines", () => {
  it("uses the server's answer and keeps its source honest", async () => {
    const f = reply({ source: "ai", lines: ["From the model."] });
    expect(await getCoachLines(run, { baseUrl: "https://x.test/", fetch: f })).toEqual({ source: "ai", lines: ["From the model."] });
    expect((f as any).mock.calls[0][0]).toBe("https://x.test/coach");
    expect((await getCoachLines(run, { baseUrl: "https://x.test", fetch: reply({ source: "template", lines: ["T."] }) })).source).toBe("template");
  });
  it("writes it on the device when there is no server, or the server fails or answers rubbish", async () => {
    const cases = [
      getCoachLines(run, { baseUrl: "" }),
      getCoachLines(run, { baseUrl: "https://x.test", fetch: reply({ error: "x" }, 500) }),
      getCoachLines(run, { baseUrl: "https://x.test", fetch: reply({ source: "ai", lines: [] }) }),
      getCoachLines(run, { baseUrl: "https://x.test", fetch: vi.fn(async () => { throw new TypeError("net"); }) as unknown as typeof fetch }),
    ];
    for (const r of await Promise.all(cases)) {
      expect(r.source).toBe("local");
      expect(r.lines.join(" ")).toMatch(/doing 50 km\/h/);
    }
  });
});
