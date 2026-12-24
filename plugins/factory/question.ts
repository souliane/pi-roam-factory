// The question the factory asks a person in the Inbox. Data only: every facet imports it.

import { arr, bool, editor, obj, oneOf, opt, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { saysSomething } from "./engine/own-words.ts";
import { messages } from "./messages.ts";
import { SeenPages } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import { refused } from "./refused.ts";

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

/** The one choice of the card about the missing sign-in to GitHub. */
export const LOOK = "Look again";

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
		const { card, choices } = input;
		if (choice !== undefined && !choices.includes(choice)) throw refused("notOffered");
		if (choice !== undefined) return;
		if (!takesWordsAlone(input)) throw refused(card === "outsider" ? "pressYesOrNo" : "pressAButton");
		if (!saysSomething(words, choices)) throw refused(card === "merge" ? "sayOrMerge" : "sayMore");
	},
});
