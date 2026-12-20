// The coach. Everything here is pure TypeScript with no network: a model, when there is one, is passed in.
export { debrief } from "./debrief";
export { familyMessage, familyTemplate } from "./family";
export { chooseReplay, replayRationale, replayTemplate } from "./replay";
export { parseTripText, parseTripWithModel } from "./intake";
export { bedrockLlm, fromConverse, toConverse } from "./bedrock";
export { validateText } from "./validate";
export { templateDebrief } from "./template";
export type { CoachContext, CoachResult, Llm } from "./types";
