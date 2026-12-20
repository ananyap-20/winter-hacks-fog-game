// POST /coach. The grounded coach (Ishaan's coach/): a model writes the debrief, and every number it says is
// checked against the calculation. If Bedrock is unavailable, throttled, or the text fails the checks, the
// answer is the template, with source "template". The caller never sees provider errors; they go to the log.
import { BedrockRuntimeClient, ConverseCommand, type ConverseCommandInput } from "@aws-sdk/client-bedrock-runtime";
import { coachResponse } from "../../../coach/api.ts";
import { bedrockLlm, type ConverseInput, type ConverseOutput } from "../../../coach/bedrock.ts";
import type { Llm } from "../../../coach/types.ts";
import { readJsonObject, respond, type LambdaEvent } from "../http.ts";

// Built on the first call, so a missing setting shows up as the template, not a failed deploy.
let cached: Llm | null | undefined;

function realLlm(): Llm | undefined {
  if (cached !== undefined) return cached ?? undefined;
  const modelId = process.env["BEDROCK_MODEL_ID"];
  if (!modelId) {
    console.error("coach: BEDROCK_MODEL_ID is not set, using the template");
    cached = null;
    return undefined;
  }
  const client = new BedrockRuntimeClient({ region: process.env["BEDROCK_REGION"] ?? "ap-south-1", maxAttempts: 2 });
  const inner = bedrockLlm(
    (input: ConverseInput) => client.send(new ConverseCommand(input as unknown as ConverseCommandInput)) as unknown as Promise<ConverseOutput>,
    modelId,
  );
  // Log why a model call failed, then rethrow so coachResponse falls back to the template.
  cached = async (req) => {
    try {
      return await inner(req);
    } catch (err) {
      console.error("coach: model call failed:", err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      throw err;
    }
  };
  return cached;
}

export function makeHandler(llm?: () => Llm | undefined) {
  return async function handler(event: LambdaEvent) {
    return respond(event, "POST", async () => coachResponse(readJsonObject(event), (llm ?? realLlm)()));
  };
}

export const handler = makeHandler();
