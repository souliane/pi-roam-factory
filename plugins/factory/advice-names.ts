// The names of the two tools for questions, which the server's texts say and the worker gives.

import { agentTool } from "@earendil-works/pi-roam/v1";
import { AdviceKind, QuestionKind } from "./advice.ts";

/** In a session at work. */
export const ASK_FIRST = agentTool(QuestionKind.name, "ask");

/** In the session that answers. */
export const HAND_IN_ADVICE = agentTool(AdviceKind.name, "answer");
