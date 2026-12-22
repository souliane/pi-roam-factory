// How a question ended, as the input that tells the asking agent: who it is from, what the model reads and what the
// transcript keeps. Pure: `follow.ts` sends it.

import type { RequestOutcome, Static } from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { ChoiceQuestion, type InboxAnswerData } from "./contract.ts";
import type { Question } from "./own.server.ts";
import { inboxPlugin } from "./plugin.ts";

/** A settled question's input (see the file's head). */
export type Told = { readonly author: InputAuthor; readonly text: string; readonly data: InboxAnswerData };

/** The author of news no person gave: an expiry, or an answer another agent took from the chat. */
const INBOX: InputAuthor = { kind: "plugin", plugin: inboxPlugin.name, name: "Inbox" };

/** What the model reads before the JSON of an answer. */
export const ANSWER_LEAD = "Inbox answer (JSON):";

/**
 * What the agent that asked `question` is told of `outcome`. `undefined`: nothing, because the agents closed the card
 * themselves (withdrew it, or settled it in the asking conversation) or because the session is gone.
 */
export function toldOf({ asked, chat }: Question, outcome: RequestOutcome): Told | undefined {
	const { request, question, choices } = asked;
	const told = (author: InputAuthor, ended: Omit<InboxAnswerData, "request" | "question">): Told => {
		const data = { request, question, ...ended };
		return { author, text: `${ANSWER_LEAD} ${JSON.stringify(data)}`, data };
	};
	switch (outcome.kind) {
		case "resolved": {
			// The first answer settles a question: its result is that answer, by the one person who gave it.
			const { text } = answerIn(outcome.result);
			const [by] = outcome.answers;
			const choice = (choices ?? []).indexOf(text) + 1;
			return told(personOr(by?.person, by?.name), { status: "answered", text, ...(choice === 0 ? {} : { choice }) });
		}
		case "declined":
			return told(personOr(outcome.by, outcome.name), { status: "declined" });
		case "expired":
			return told(INBOX, { status: "expired" });
		case "closed":
			return chat === null || chat.conversation === asked.conversation
				? undefined
				: told(INBOX, { status: "settled", text: chat.text });
	}
}

/** The person who answered on the card, signed in as themselves; the Inbox once they were removed (no name is kept). */
function personOr(person: string | undefined, name: string | undefined): InputAuthor {
	if (person === undefined || name === undefined) return INBOX;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: an outcome keeps the person's id as a plain text
	return { kind: "person", person, name } as InputAuthor;
}

/** A card's answer as this version of the question has it. */
function answerIn(result: Parameters<typeof ChoiceQuestion.answerAt>[0]): Static<typeof ChoiceQuestion.answer> {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: `answerAt` checks it against the version it was given in and brings it to this one
	return ChoiceQuestion.answerAt(result) as Static<typeof ChoiceQuestion.answer>;
}
