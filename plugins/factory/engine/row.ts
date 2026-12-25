// What a row of the tables of steps is made of, and who makes its event happen (`flow.ts`, `flow-here.ts`).

import type * as is from "./case.ts";
import type { State, Step } from "./shapes.ts";

export type Event =
	| "seen open"
	| "merged on GitHub"
	| "closed or taken back"
	| "the session ended"
	| "a person says yes"
	| "a person says no"
	| "sent back with a wish"
	| "Coding is due"
	| "Reviewing is due"
	| "Shipping is due"
	| "GitHub or git refused"
	| "a text must not go onto GitHub"
	| "GitHub isn't ready for it yet"
	| "its commit is made"
	| "somebody pushed meanwhile"
	| "only a person may send it"
	| "it can never be sent"
	| "a person lets it go"
	| "it isn't what was read"
	| "it conflicts with what goes before it";

export type Deed =
	| "start a session"
	| "ask a person"
	| "open the pull request"
	| "post the review"
	| "merge exactly this commit"
	| "count a try"
	| "count a round"
	| "count from zero"
	| "count a second try"
	| "go on after others repaired it"
	| "take up a new word"
	| "bring it up to date"
	| "close the pull request"
	| "take the wish as done"
	| "make the one commit"
	| "keep the review here"
	| "send exactly this commit"
	| "let this commit go"
	| "say that it was read"
	| "forget what isn't on GitHub";

export type Row = {
	readonly from: readonly State[];
	readonly when: Event;
	readonly only: is.Question;
	readonly to: State;
	readonly and?: readonly Deed[];
};

/** Who makes an event happen. */
export const BY: Partial<Record<Event, Step["by"]>> = {
	"the session ended": "agent",
	"a person says yes": "person",
	"a person says no": "person",
	"sent back with a wish": "person",
	"a person lets it go": "person",
	"Coding is due": "factory",
	"Reviewing is due": "factory",
	"Shipping is due": "factory",
	"a text must not go onto GitHub": "factory",
	"it isn't what was read": "factory",
	"it can never be sent": "factory",
	"it conflicts with what goes before it": "factory",
};

/** Whether a person makes it happen, by an answer to a card. */
export function isAnAnswer(event: Event): boolean {
	return BY[event] === "person";
}

/** Whether GitHub shows it, while a session may be at work. */
export function isShownByGitHub(event: Event): boolean {
	return ["seen open", "merged on GitHub", "closed or taken back"].includes(event);
}
