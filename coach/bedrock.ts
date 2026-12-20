// Maps our provider-neutral chat shape to the Amazon Bedrock Converse API and back. Pure functions, no SDK:
// the Lambda (Ananya's) makes the actual call with @aws-sdk/client-bedrock-runtime and passes the JSON through.
//
//   const llm = bedrockLlm(async (input) => client.send(new ConverseCommand(input)), MODEL_ID);
//   const result = await debrief(ctx, llm);
//
// The model id is a parameter, not a constant here: which model the account may use is a decision for the
// AWS side (docs/aws-setup.md).
import type { Block, Llm, LlmRequest, LlmResponse } from "./types";

export interface ConverseInput {
  modelId: string;
  system: { text: string }[];
  messages: { role: "user" | "assistant"; content: Record<string, unknown>[] }[];
  toolConfig?: { tools: { toolSpec: { name: string; description: string; inputSchema: { json: unknown } } }[] };
  inferenceConfig: { maxTokens: number; temperature: number };
}

export interface ConverseOutput {
  output?: { message?: { content?: Record<string, unknown>[] } };
  stopReason?: string;
}

function blockOut(b: Block): Record<string, unknown> {
  switch (b.type) {
    case "text":
      return { text: b.text };
    case "tool_use":
      return { toolUse: { toolUseId: b.id, name: b.name, input: b.input } };
    case "tool_result":
      return { toolResult: { toolUseId: b.toolUseId, content: [{ text: b.text }] } };
  }
}

export function toConverse(req: LlmRequest, modelId: string, temperature = 0.2): ConverseInput {
  return {
    modelId,
    system: [{ text: req.system }],
    messages: req.messages.map((m) => ({ role: m.role, content: m.content.map(blockOut) })),
    toolConfig: req.tools.length
      ? { tools: req.tools.map((t) => ({ toolSpec: { name: t.name, description: t.description, inputSchema: { json: t.inputSchema } } })) }
      : undefined,
    inferenceConfig: { maxTokens: req.maxTokens, temperature },
  };
}

export function fromConverse(res: ConverseOutput): LlmResponse {
  const content: Block[] = [];
  for (const part of res.output?.message?.content ?? []) {
    if (typeof part.text === "string") content.push({ type: "text", text: part.text });
    const tu = part.toolUse as { toolUseId?: string; name?: string; input?: Record<string, unknown> } | undefined;
    if (tu?.toolUseId && tu.name) content.push({ type: "tool_use", id: tu.toolUseId, name: tu.name, input: tu.input ?? {} });
  }
  const stop = res.stopReason === "tool_use" ? "tool_use" : res.stopReason === "max_tokens" ? "max_tokens" : "end_turn";
  return { content, stop };
}

export function bedrockLlm(invoke: (input: ConverseInput) => Promise<ConverseOutput>, modelId: string): Llm {
  return async (req) => fromConverse(await invoke(toConverse(req, modelId)));
}
