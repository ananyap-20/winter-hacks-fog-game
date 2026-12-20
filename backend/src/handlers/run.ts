// POST /run. Writes the runs table and the counters table, nothing else.
// The summary has no name, id or IP address. The stored copy gets a random id and an expiry (30 days).
import type { RunStored } from "../../types.ts";
import { realDeps, type GetDeps } from "../deps.ts";
import { readJsonObject, respond, type LambdaEvent } from "../http.ts";
import { deltaForRun } from "../stats.ts";
import { validateRunSummary } from "../validate.ts";

export function makeHandler(getDeps: GetDeps) {
  return (event: LambdaEvent) =>
    respond(event, "POST", async () => {
      const run = validateRunSummary(readJsonObject(event));
      const deps = await getDeps();
      await deps.storage.putRun(deps.newId(), run, Math.floor(deps.nowMs() / 1000));
      const delta = deltaForRun(run);
      if (delta.runs > 0) await deps.storage.addToCounters(delta); // no guess or no stop: stored, not counted
      const body: RunStored = { ok: true };
      return { status: 201, body };
    });
}

export const handler = makeHandler(realDeps);
