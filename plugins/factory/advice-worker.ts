// The two tools for questions in a session: the one with which an agent at work asks another agent first, with the gate that
// holds a question to a person back until then, and the one with which the other agent answers.

import { type Context, forbidden, obj, type Reference, str } from "@earendil-works/pi-roam/v1";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, type HarnessPart, type HeldThing } from "@earendil-works/pi-roam/v1/worker/harness";
import { ASK_TOOL } from "../inbox/contract.ts";
import { processorsHook } from "../shared/fence/processors.ts";
import { onlyThese } from "../shared/fence/tools.ts";
import { type AdviceKind, AskedFirst, HandedAdvice, type QuestionKind } from "./advice.ts";
import { ASK_FIRST, HAND_IN_ADVICE } from "./advice-names.ts";
import { heardAtOnce, NOT_YET } from "./advice-words.ts";
import { readOnlyHook } from "./read-only-hook.ts";
import { timeLimitHook } from "./time-limit-hook.ts";

type Held<Kind extends typeof QuestionKind | typeof AdviceKind> = HeldThing<Kind>["ref"];

/** For a session at work. */
export function questionPart(ref: Held<typeof QuestionKind>): HarnessPart {
	return {
		hooks: [gate(() => ref.mayAsk?.value === true)],
		description: "Asks another agent before a person is asked.",
		tools: [askFirstTool(ref)],
	};
}

/** For the session that answers. A script's calls go through the same hooks. */
export function advicePart(ref: Held<typeof AdviceKind>): HarnessPart {
	return {
		hooks: [timeLimitHook, readOnlyHook, onlyThese("read", "bash", "codemode", HAND_IN_ADVICE), processorsHook],
		description: "Hands in the answer this session was started for.",
		tools: [answerTool(ref)],
	};
}

function gate(mayAsk: () => boolean) {
	return hook(ToolTask, {
		beforeTool: async ({ name }) => (name === ASK_TOOL && !mayAsk() ? { block: NOT_YET } : undefined),
	});
}

function askFirstTool(ref: Partial<Pick<Reference<typeof QuestionKind.contract>, "ask">>) {
	return defineTool({
		name: ASK_FIRST,
		description:
			"Asks another agent, who looks into it and has no part in your work, before a person is asked. It answers how " +
			"something is built, tested, named or arranged in this repository, and what the product does, also how an " +
			"amount is worked out or shown, where a written text says it; anything else is for a person, and this says so " +
			"at once. `about`: what it is really about, also where it only looks like a question of how to build; `money` " +
			"means that something is bought or paid for. `take`: the answer you would take, and why. The answer comes " +
			"later, as a message.",
		parameters: AskedFirst,
		structuredOutputSchema: obj({ next: str() }),
		direct: true,
		execute: async (asked, _api, context: Context) => {
			if (ref.ask === undefined) throw forbidden("souliane.factory: this session may not ask any more");
			return answered({ next: heardAtOnce(await ref.ask(asked, context)) });
		},
	});
}

function answerTool(ref: Partial<Pick<Reference<typeof AdviceKind.contract>, "handIn">>) {
	return defineTool({
		name: HAND_IN_ADVICE,
		description:
			'Hands in your answer, as your last step; a second call replaces the first. `settled_by`: "how it is built ' +
			'here" only for how something is built, tested, named or arranged here; "a written text says it", with `where` ' +
			"that is and its `words` as they stand there, a whole sentence or line of at least four words, which are looked " +
			'for; "only a person can" for all else, and in doubt. `for_person`: then the question in one plain sentence, for ' +
			"somebody who doesn't know the code.",
		parameters: HandedAdvice,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (advice, _api, context: Context) => {
			if (ref.handIn === undefined) throw forbidden("souliane.factory: nobody waits for this answer any more");
			await ref.handIn(advice, context);
			return answered({});
		},
	});
}
