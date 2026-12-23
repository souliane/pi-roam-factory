// The question the factory asks a person in the Inbox. Data only: every facet imports it.

import { arr, editor, invalid, obj, oneOf, opt, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { CARD_KINDS } from "./engine/shapes.ts";
import { messages } from "./messages.ts";
import { SeenPages } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";

/** What a question is about. */
export const Card = oneOf(...CARD_KINDS);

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
	/** The factory that asks, for the address of its pictures. */
	factory: opt(FactoryId),
	/** The session that built it, while there is one. */
	session: opt(SessionId),
	/** What the change looks like, before and after. */
	seen: opt(SeenPages),
});

/** One of the choices; to a doubt about a wish also what the person says instead. */
const Answer = obj({ choice: str({ min: 1, max: 2000 }) });

/** Whether a question about `card` takes a person's own words, too. */
export function takesWords(card: Card): boolean {
	return card === "check";
}

/** A question the factory asks in the Inbox: one of `choices`, or own words where it takes them. The first answer settles it. */
export const FactoryQuestion = factoryPlugin.request("question", {
	version: 3,
	input: QuestionInput,
	answer: Answer,
	// Version 1 had none of what the card shows of the change, and each of it may be left out; version 2 took no own words.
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
	validateAnswer: ({ card, choices }, { choice }) => {
		const isOwn = takesWords(card) && choice.trim() !== "";
		if (!isOwn && !choices.includes(choice)) throw notOffered();
	},
});

/** The refusal of an answer the question did not offer. */
function notOffered() {
	return invalid("args", "souliane.factory: answer with one of the offered choices", {
		message: messages.message("notOffered"),
	});
}
