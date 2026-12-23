// How a question ended, as the input that tells the asking agent: who it is from, what the model reads and what the
// transcript keeps. Pure: `follow.ts` sends it.

import type { RequestOutcome, Static } from "@earendil-works/pi-roam/v1";
import type { InputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { ChoiceQuestion, type InboxAnswerData } from "./contract.ts";
import type { Question } from "./own.server.ts";
import { inboxPlugin } from "./plugin.ts";

/** A settled question's input (see the file's head). */
export type Told = { readonly author: InputAuthor; readonly text: string; readonly data: InboxAnswerData };

/** The author of news no person gave: an expiry, or a card another agent closed. */
const INBOX: InputAuthor = { kind: "plugin", plugin: inboxPlugin.name, name: "Inbox" };

/** What the model reads before the JSON of an answer. */
export const ANSWER_LEAD = "Inbox answer (JSON):";

/**
 * What the agent that asked `question` is told of `outcome`. `undefined`: nothing, because the asking agent
 * closed the card itself (took it back, or settled it with the chat's answer) or because the session is gone.
 */
export function toldOf(kept: Question, outcome: RequestOutcome): Told | undefined {
	const { choices } = kept.asked;
	const told = (author: InputAuthor, ended: Ended) => toldAs(kept, author, ended);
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
			return closedByAgent(kept);
	}
}

type Ended = Omit<InboxAnswerData, "request" | "question">;

/** What the asking agent is told of a card that an agent closed: nothing when it did so itself. */
function closedByAgent(kept: Question): Told | undefined {
	const { asked, chat, back } = kept;
	const isNews = (by: string) => by !== asked.conversation;
	if (back !== null)
		return isNews(back.conversation) ? toldAs(kept, INBOX, { status: "withdrawn", text: back.why }) : undefined;
	if (chat === null || !isNews(chat.conversation)) return undefined;
	return toldAs(kept, INBOX, { status: "settled", text: chat.text });
}

function toldAs({ asked: { request, question } }: Question, author: InputAuthor, ended: Ended): Told {
	const data = { request, question, ...ended };
	return { author, text: `${ANSWER_LEAD} ${JSON.stringify(data)}`, data };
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
