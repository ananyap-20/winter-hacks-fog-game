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

## Wiring Bedrock (for the Lambda)

`backend/src/debrief.ts` is template text today. To use a model, in the Lambda:

```ts
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { bedrockLlm, debrief } from "../../coach";

const client = new BedrockRuntimeClient({ region: "ap-south-1" }); // check Bedrock is offered in the region
const llm = bedrockLlm((input) => client.send(new ConverseCommand(input)), process.env.BEDROCK_MODEL_ID!);
const result = await debrief({ run, plan: null }, llm);
```

The model id is yours to choose; it is an environment variable, not a constant here. The Lambda needs
`bedrock:InvokeModel` on that model. Throttle the endpoint: each debrief is up to five model calls.
If Bedrock is unreachable, `debrief` returns the template, so the endpoint keeps working.

## Adding to the eval

When the coach gets something wrong, add the drive to `CASES`, or the bad sentence to `BAD_OUTPUTS`, in
`eval/cases.ts`. Run `npm test`.

## What is not tested

No real model has been called. The tests use scripted models that stand in for one, so they show the checks
work, not that any particular model writes well. Try one and look at what the validator rejects.
