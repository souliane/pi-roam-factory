// The plugin's contract: the agents' "ask with choices" tools kind, the request type its `ask` raises, and the entry its
// answers come back as. Data only: every facet imports it.
//
// - `QuestionsKind` (`souliane.inbox.questions`): whether the session's agents may ask. The plugin seeds one in Pi, so
//   every session has the tools unless a place hides it or a nearer one overrides it. Its one switch is asking: `open`,
//   `settle` and `withdraw` act on questions already asked, so they stay while a place switches asking off.
// - `ChoiceQuestion` (`souliane.inbox.choice`): a question with optional choices. The card offers the choices as radio
//   buttons and always a text box for any other answer; the answer is the text either way. Unlike Things' own Question
//   it accepts a text that is no choice, and it takes no choices at all (an open question). Its `links` are the card's
//   to open and its `copies` the card's to copy: the texts are plain.
// - `InboxAnswer` (`souliane.inbox.answer`): how a question ended, as the input that tells the asking agent.

import {
	agentTool,
	arr,
	type JsonValue,
	obj,
	opt,
	participant,
	type RequestId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { COPIES_MAX, LABEL_MAX, LINKS_MAX, URL_MAX } from "./links.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";

// What an agent wrote for a card, and whether it is all to be seen there; other plugins' cards ask the same.
export { isAsSeen, listedAs } from "./links.ts";
// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The longest question, and the most and longest choices: what the card can show whole. */
export const QUESTION_MAX = 4000;
export const CHOICES_MAX = 10;
export const CHOICE_MAX = 400;
/** The longest answer: a typed one. */
export const ANSWER_MAX = 4000;

/** The tools' one switch, the last part of `ask`'s name (`souliane__inbox__questions__ask`). */
export const ASK_SWITCHES = ["ask"] as const;

/** The ask tools; Use gives the agents `open`, `settle` and `withdraw`, and `ask` while its switch is on. */
export const QuestionsKind = inboxPlugin.thing("questions", toolSwitches(ASK_SWITCHES, "Ask with choices"));

/** The agents' tools by their full names: asks a question with choices and a box for any other answer. */
export const ASK_TOOL = agentTool(QuestionsKind.name, "ask");

/** Lists the session's open questions. */
export const OPEN_TOOL = agentTool(QuestionsKind.name, "open");

/** Closes an open question that a person answered in the chat. */
export const SETTLE_TOOL = agentTool(QuestionsKind.name, "settle");

/** Takes back an open question that nobody has to answer any more. */
export const WITHDRAW_TOOL = agentTool(QuestionsKind.name, "withdraw");

/** All of them: whoever closes tools to a session and lets it ask opens these. */
export const QUESTION_TOOLS: readonly string[] = [ASK_TOOL, OPEN_TOOL, SETTLE_TOOL, WITHDRAW_TOOL];

/** A link the card lists under the question: the words it had in the text, and its address. */
export const QuestionLink = obj({
	label: str({ min: 1, max: LABEL_MAX }),
	url: str({ min: 1, max: URL_MAX }),
});

/** A link the card lists (see `QuestionLink`). */
export type QuestionLink = Static<typeof QuestionLink>;

/** A question a person answers in the Inbox: a choice if there are any, or any text. The first answer settles it. */
export const ChoiceQuestion = inboxPlugin.request("choice", {
	// 2: `choices` (optional) instead of `options` (required). 3: `links` (optional). 4: `copies` (optional). A changed
	// shape at one version is refused by Things.
	version: 4,
	input: obj({
		question: str({ min: 1, max: QUESTION_MAX }),
		// Left out: an open question, the card is the text box alone.
		choices: opt(arr(str({ min: 1, max: CHOICE_MAX }), { min: 1, max: CHOICES_MAX })),
		// Left out: nothing to open.
		links: opt(arr(QuestionLink, { min: 1, max: LINKS_MAX })),
		// What the question and its reason had between backticks. Left out: nothing to copy.
		copies: opt(arr(str({ min: 1, max: QUESTION_MAX }), { min: 1, max: COPIES_MAX })),
	}),
	answer: obj({ text: str({ min: 1, max: ANSWER_MAX }) }),
	answeredBy: { atLeast: participant },
	// Raised by the session's agents, from their call: its card shows under that call, and only a request raised so can be
	// withdrawn by the session that asked, which is how an answer given in the chat closes the card.
	raisedBy: "agents",
	workerRaise: true,
	// Things' own notice holds no answer: this plugin's server sends the settled answer itself (`follow.ts`).
	notice: false,
	title: messages.message("requestTitle"),
	describe: ({ question }) => question,
	waiting: "Waiting for an answer",
	// A stored request of an older version keeps reading: version 1's `options` are the `choices`, neither 1 nor 2 had
	// `links`, and 3 reads as it is. The answer did not change.
	migrate: {
		input: (old: JsonValue, from: number) => inputNow(old, from),
		answer: (old: JsonValue) => answerNow(old),
	},
});

/**
 * How a question ended, as its input tells the asking agent. By another agent of its session: `settled`, with an answer
 * from the chat, or `withdrawn`, with the reason as its text.
 */
export type InboxAnswerData = {
	readonly request: RequestId;
	readonly question: string;
	readonly status: "answered" | "declined" | "expired" | "settled" | "withdrawn";
	/** The answer's words, and the 1-based choice they are when they match one. */
	readonly text?: string;
	readonly choice?: number;
};

/** A settled question in the asking conversation (a changed shape is a new entry kind). */
export const InboxAnswer = inboxPlugin.entry<InboxAnswerData>("answer");

/** An older stored request's input as this version reads it. */
function inputNow(old: JsonValue, from: number): { question: string; choices?: string[] } {
	// Version 4 only added a field, so a version 3 input is one of today's, its links with it.
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the type checks what a migration gives against its schema
	if (from === 3) return old as { question: string };
	if (typeof old !== "object" || old === null || Array.isArray(old)) return { question: "" };
	const question = typeof old.question === "string" ? old.question : "";
	const given = from === 1 ? old.options : old.choices;
	const choices = Array.isArray(given) ? given.filter((each): each is string => typeof each === "string") : [];
	return choices.length === 0 ? { question } : { question, choices };
}

/** An older stored request's answer as this version reads it (`{ text }` in all). */
function answerNow(old: JsonValue): { text: string } {
	if (typeof old !== "object" || old === null || Array.isArray(old)) return { text: "" };
	return { text: typeof old.text === "string" ? old.text : "" };
}
