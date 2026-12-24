// The rule that makes the Inbox the agents' one way to ask a person, in two parts of one always-installed extension:
//
// - a prompt section (`ask-inbox`): every question to the user goes through `souliane__inbox__questions__ask`, never
//   only as plain text in a message, with the choices as radio buttons and the text box always there; and a question
//   the person answers in the chat instead is settled with their words, never on a guess, and a needless one is taken back;
// - a gate on Things' own `pi__things__workspace__ask`, whose card has no text box beside radio buttons (its server
//   refuses a typed answer when choices are given): while our ask is a tool the agent can call, a call of the built-in
//   one is refused with the name of ours.
//
// Both act only while our tool is callable: where a place switches it off, the agents ask the built-in way again.

import { defineExtension, hook, section, type ToolHookCall, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { ANSWER_LEAD } from "./answer.ts";
import { ASK_TOOL, OPEN_TOOL, SETTLE_TOOL, WITHDRAW_TOOL } from "./contract.ts";
import { inboxPlugin } from "./plugin.ts";

/** Things' own question tool, installed under the places and things tools (`pi__things__workspace`). */
export const BUILT_IN_ASK = "pi__things__workspace__ask";

/** What the agent is told, in the prompt while our ask is callable. Plain English: prompts are never translated. */
export const RULE_TEXT =
	`Ask every question to the user through the Inbox with \`${ASK_TOOL}\`, every time: interview-style questions, ` +
	'"which option?" questions, confirmations. Never ask only in plain text at the end of your message. Pass ' +
	"`choices` when there are options: the card shows them as radio buttons and always adds a text box for any other " +
	'answer, so don\'t number the choices or add a "something else" choice. Leave `choices` out for an open question. ' +
	"One question per call, with what the person needs to decide in `why`. Whatever you name that has an address (a pull " +
	"request, an issue, a page) is a Markdown link there, `[words](https://…)`: the card lists the links to click, and " +
	"offers what the question or `why` has between backticks to copy. The call returns at once; the answer comes " +
	`later as a message, "${ANSWER_LEAD} {…}", naming the question. Go on with what doesn't depend on it, then end ` +
	"your turn: don't wait or poll. If they decline, don't ask the same question again.\n\n" +
	"The person may answer in the chat instead of on the card. When their message plainly answers an open question, " +
	`call \`${SETTLE_TOOL}\` with its \`request\` and their words: that closes the card. When it is about something ` +
	`else, leave the question open; never settle on a guess. \`${OPEN_TOOL}\` lists the questions still open, for ` +
	"example after a compaction. When nobody has to answer a question of yours any more, take it back at once with " +
	`\`${WITHDRAW_TOOL}\` and a short \`why\`.\n\n` +
	`\`${BUILT_IN_ASK}\` is refused while these tools are available. For Admin rights, a sign-in or a new thing, ` +
	"use `ask_elevation`, `ask_sign_in` or `request` instead.";

/** What a refused call of the built-in ask is told. */
export const REFUSAL = `Ask through \`${ASK_TOOL}\` instead: its card shows your choices as radio buttons with a text box for any other answer. Same question, same \`why\`; \`choices\` is optional.`;

/** Whether a call is one of the built-in ask, as a model-issued or a nested call names it. */
export function isBuiltInAsk(call: Pick<ToolHookCall, "name">): boolean {
	return call.name === BUILT_IN_ASK;
}

/** The extension: the section and the gate. */
export function askRule() {
	return defineExtension({
		name: inboxPlugin.id("rule"),
		sections: [
			section("ask-inbox", ({ agent }) => (agent.callable.some(({ name }) => name === ASK_TOOL) ? RULE_TEXT : "")),
		],
		hooks: [
			hook(ToolTask, {
				beforeTool: async (call, api, context) => {
					if (!isBuiltInAsk(call)) return undefined;
					const agent = await api.agent(context);
					if (!agent.callable.some(({ name }) => name === ASK_TOOL)) return undefined;
					return { block: REFUSAL };
				},
			}),
		],
	});
}
