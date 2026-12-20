// What the coach needs from the outside, and nothing else. No network, no SDK: the model is a function
// you pass in (see llm.ts), so everything here runs and tests offline.
import type { Plan, RunSummary } from "../shared/types";

export interface CoachContext {
  run: RunSummary;
  plan: Plan | null; // the plan the player chose, if there was one
}

// ---- A small, provider-neutral shape for a chat with tools (bedrock.ts maps it to the Converse API) ----

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
}

export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; toolUseId: string; text: string };

export interface Message {
  role: "user" | "assistant";
  content: Block[];
}

export interface LlmRequest {
  system: string;
  messages: Message[];
  tools: ToolDef[];
  maxTokens: number;
}

export interface LlmResponse {
  content: Block[];
  stop: "end_turn" | "tool_use" | "max_tokens";
}

export type Llm = (req: LlmRequest) => Promise<LlmResponse>;

// What every coach function answers. `source` says whether a model wrote it or the template did.
export interface CoachResult {
  source: "ai" | "template";
  lines: string[];
  // Why the template was used instead of a model: no model given, it failed, or its answer didn't check out.
  reason?: string;
  toolsUsed: string[];
}
