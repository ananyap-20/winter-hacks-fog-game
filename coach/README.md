# coach/

The grounded coach: it explains a drive in plain words, and never says a number the calculation didn't produce.
Pure TypeScript, no network and no SDK. A model, when there is one, is passed in as a function.

| File | What it does |
|---|---|
| `facts.ts` | The facts of a drive, worked out with `shared/stopping.ts` |
| `tools.ts` | The tools a model may call: `get_facts`, `stopping_distance`, `safe_speed` |
| `validate.ts` | Checks a model's text: every number is in a tool result, nothing about accidents or injury, no blame, no rules, short |
| `template.ts` | The debrief with no model. The fallback, and the reference the eval holds models to |
| `generate.ts` | The tool loop. Any problem throws a short reason, and the caller shows the template |
| `debrief.ts` | `debrief(ctx, llm?)`: the debrief. Never throws |
| `intake.ts` | A sentence to trip-form fields: a parser offline, a model optionally, both checked |
| `family.ts` | The message to send home before a trip |
| `replay.ts` | Which ghost speeds the replay should use for this player's stop, and one line saying why |
| `bedrock.ts` | Maps our chat shape to the Bedrock Converse API and back (pure) |
| `eval/cases.ts` | The eval set: drives, and model outputs the validator must reject |

## Using it

```ts
import { debrief } from "../coach";
const result = await debrief({ run, plan }); // no model: the template
result.source; // "template" | "ai"
result.lines;  // string[]
result.reason; // why the template was used, if it was
```

## Wiring Bedrock: the `POST /coach` route (for the backend)

The planner page already calls `POST {VITE_API_URL}/coach` with the sim's run summary and shows the answer under
"Your last drive". Without the route it falls back to the template on the player's device, labelled as such.
`coach/api.ts` does everything except talk to AWS, so the Lambda is a few lines:

```ts
// backend/src/handlers/coach.ts
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { coachResponse } from "../../../coach/api";
import { bedrockLlm } from "../../../coach/bedrock";
import { readJsonObject, respond, type LambdaEvent } from "../http.ts";

const client = new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION });
const llm = bedrockLlm((input) => client.send(new ConverseCommand(input)) as never, process.env.BEDROCK_MODEL_ID!);

export async function handler(event: LambdaEvent) {
  return respond(event, "POST", async () => coachResponse(readJsonObject(event), llm));
}
```

In `template.yaml`: a function with that handler, a `POST /coach` route, **timeout 25 s** (a debrief is up to five
model calls), env `BEDROCK_MODEL_ID` and `BEDROCK_REGION`, and a policy of `bedrock:InvokeModel` on that one model.
Add `@aws-sdk/client-bedrock-runtime` to `backend/package.json`. In the Bedrock console, turn on access to the model.

Choose the model in the Bedrock console's model catalog: a small, fast one is plenty, and use the id or inference
profile the console shows for your region. It is an environment variable on purpose, not a constant here.
`coachResponse` never returns provider errors: if Bedrock fails, is throttled, or the model's text doesn't check out,
the answer is the template with `source: "template"`, so the endpoint keeps working.

To check it is real: `curl -X POST $API/coach -d @run.json` should return `"source":"ai"`. If it says `template`,
look in the Lambda's log for why.

## Adding to the eval

When the coach gets something wrong, add the drive to `CASES`, or the bad sentence to `BAD_OUTPUTS`, in
`eval/cases.ts`. Run `npm test`.

## What is not tested

No real model has been called, and no deployed route calls one yet. The tests use scripted models that stand in for one, so they show the checks
work, not that any particular model writes well. Try one and look at what the validator rejects.
