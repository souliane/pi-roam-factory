// The question the factory asks a person in the Inbox. Data only: every facet imports it.

import { arr, bool, editor, obj, oneOf, opt, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { DO_MORE, SEND_IT, saysSomething } from "./engine/own-words.ts";
import { messages } from "./messages.ts";
import { SeenPages } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import { refused } from "./refused.ts";
import { REPAIR, WITHOUT } from "./setup-card.ts";

/** What a question is about. `check`: nothing any more, but such cards are stored. */
export const Card = oneOf("merge", "outsider", "check", "stuck");

/** What a question is about (see `Card`). */
export type Card = Static<typeof Card>;

/** A link the card shows under its text. */
export const CardLink = obj({
	label: str({ min: 1, max: 300 }),
	url: str({ min: 1, max: 2000, pattern: "^https://" }),
});

const QuestionInput = obj({
	card: Card,
	/** `owner/name`. */
	repository: str({ min: 1, max: 140 }),
	text: str({ min: 1, max: 4000 }),
	choices: arr(str({ min: 1, max: 200 }), { min: 1, max: 6 }),
	links: arr(CardLink, { max: 10 }),
	/** Words sent without a button decide too. */
	wordsDecide: opt(bool()),
	/** The factory that asks, for the address of its pictures. */
	factory: opt(FactoryId),
	/** The session that built it, while there is one. */
	session: opt(SessionId),
	/** What the change looks like, before and after. */
	seen: opt(SeenPages),
});

/** The longest text a person writes on a card. */
export const WORDS_MAX = 4000;

/**
 * One of the choices, a person's own words, or both: then the choice decides and the words go along. About a stranger's
 * work a button has to decide. Version 3 took own words as the choice, for a card there is no more: its answers are
 * stored.
 */
const Answer = obj({ choice: opt(str({ min: 1, max: 2000 })), words: opt(str({ min: 1, max: WORDS_MAX })) });

/**
 * Words never merge, so a card to merge takes them alone, and one about a stranger's text never does. A stuck card says
 * it itself; one from before doesn't, so a button decides there.
 */
export function takesWordsAlone({ card, wordsDecide = false }: Static<typeof QuestionInput>): boolean {
	return card === "merge" || (card !== "outsider" && wordsDecide);
}

/**
 * Whether nobody would read the words that go along with `choice`, so that it isn't taken with any. “Try again” has
 * another meaning about a setup than about stuck work, where an agent gets them.
 */
export function takesNoWords({ card, choices }: Static<typeof QuestionInput>, choice: string): boolean {
	if (asksToDoMore(choices)) return true;
	if (card === "merge") return choice === choices[0];
	return choice === SEND_IT || (choices.includes(WITHOUT) && choice !== REPAIR);
}

/** Whether it is the card that has no field for words, since nobody would read any. */
export function asksToDoMore(choices: readonly string[]): boolean {
	return choices[0] === DO_MORE;
}

/** A question the factory asks in the Inbox: one of `choices`, or own words. The first answer settles it. */
export const FactoryQuestion = factoryPlugin.request("question", {
	version: 4,
	input: QuestionInput,
	answer: Answer,
	// Version 1 had none of what the card shows of the change, and each of it may be left out; no version before had `words`.
	migrate: {
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Pi Roam checks what comes out of here against the schema
		input: (old) => old as Static<typeof QuestionInput>,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Pi Roam checks what comes out of here against the schema
		answer: (old) => old as Static<typeof Answer>,
	},
	answeredBy: { atLeast: editor },
	notice: false,
	/** As long as Pi Roam allows; one that ran out is asked again. */
	lasts: 90 * 86_400_000,
	title: messages.message("cardTitle"),
	describe: ({ text }) => text,
	waiting: "Waiting for an answer",
	validateAnswer: (input, { choice, words = "" }) => {
		const { choices } = input;
		const isSaid = saysSomething(words, choices);
		if (choice === undefined) return fitAlone(input, isSaid);
		if (!choices.includes(choice)) throw refused("notOffered");
		// A page from before may still have the button.
		if (isSaid && takesNoWords(input, choice)) throw refused("wordsUnread", `“${choice}”`);
	},
});

/** Refuses words without a button that don't decide; `isSaid`: they say more than a nod. */
function fitAlone(input: Static<typeof QuestionInput>, isSaid: boolean): void {
	const { card } = input;
	if (!takesWordsAlone(input)) throw refused(card === "outsider" ? "pressYesOrNo" : "pressAButton");
	if (!isSaid) throw refused(card === "merge" ? "sayOrMerge" : "sayMore");
}
