// How a session of a loop hands in its result and looks at GitHub: a thing the plugin puts into it.

import {
	arr,
	bool,
	editor,
	int,
	invalid,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { isAsSeen, listedAs } from "../inbox/contract.ts";
import { SUGGESTION_MAX, SUGGESTIONS_MAX } from "./contract.ts";
import { messages } from "./messages.ts";
import { loopsPlugin } from "./plugin.ts";

/** A run's result. */
export const HandIn = obj({
	title: str({ min: 1, max: 200 }),
	/** Whether `title` is a question to the person: only then their phone rings. */
	asks: bool(),
	/** Markdown. */
	text: str({ max: 200_000 }),
	nothing_new: opt(bool()),
	/** What the person may want next, in their words. */
	suggestions: opt(arr(str({ min: 1, max: SUGGESTION_MAX }), { max: SUGGESTIONS_MAX })),
	/** An issue or a pull request that came of it. */
	link: opt(str({ max: 500, pattern: "^https://" })),
});

/** A run's result (see `HandIn`). */
export type HandIn = Static<typeof HandIn>;

const LISTED = {
	kind: oneOf("issue", "pull request"),
	number: int(),
	url: str(),
	author: str(),
	created: str(),
	updated: str(),
	/** `null`: left out, since its author may not write there. */
	title: union([str(), nul()]),
	/** Of a pull request of ours whose branch is in the repository itself. */
	branch: union([str(), nul()]),
	/** The names of its labels; `null` as for `title`. */
	labels: union([arr(str()), nul()]),
	/** Somebody is assigned to it, or an open issue waits for it. */
	wanted: bool(),
	/** It was closed, and somebody opened it again. */
	reopened: bool(),
};
const Listed = obj(LISTED);
export type Listed = Static<typeof Listed>;

/** What is open. Ours come first and by themselves: however many strangers write, they hide none of them. */
const Open = obj({
	/** Those of people who may write there, the one changed longest ago first, from `skip` on. */
	ours: arr(Listed),
	allOurs: int(),
	strangers: int(),
	/** The first of the strangers', without a word of theirs. */
	someStrangers: arr(Listed),
});
export type Open = Static<typeof Open>;

const Read = obj({
	...LISTED,
	state: str(),
	text: union([str(), nul()]),
	/** What people who may write there said, the newest last: after `since`, from `skip` on, as much as fits. */
	said: arr(obj({ author: str(), at: str(), text: str() })),
	/** How much of that there is after `since`. */
	allSaid: int(),
	/** How many comments and reviews by others there are. */
	leftOut: int(),
});
export type Read = Static<typeof Read>;

/** What a session asks to see of GitHub's issues and pull requests; `number` left out: all that is open. */
export const LookAtGitHub = obj({
	repository: opt(
		str({ max: 140, pattern: "^[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9._-]*[A-Za-z0-9_-][A-Za-z0-9._-]*$" }),
	),
	number: opt(int({ min: 1 })),
	/** How many to leave out at the beginning: of ours, or with `number` of what was said. */
	skip: opt(int({ min: 0 })),
	/** With `number`: only what was said after this time, written as the `at` of a comment. */
	since: opt(str({ max: 20, pattern: "^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ$" })),
});
export type LookAtGitHub = Static<typeof LookAtGitHub>;

/**
 * The most the tool answers, in bytes: a text and a comment as long as GitHub takes them, 65,536 characters of up to
 * four bytes each. At Pi's own limit of 50,000 the end of a long text would be cut off.
 */
export const ON_GITHUB_LIMITS = { maxBytes: 600_000 } as const;

/** What it gets, without the words of people who may not write there (`github-texts.ts`). */
export const OnGitHub = obj({ repository: str(), open: union([Open, nul()]), one: union([Read, nul()]) });
export type OnGitHub = Static<typeof OnGitHub>;

/** In a session of a loop: takes its result. A later one replaces it until the session's run ended. */
export const ResultKind = loopsPlugin.thing("result", {
	version: 5,
	input: obj({}),
	methods: { handIn: method(HandIn), lookAtGitHub: method(LookAtGitHub, OnGitHub) },
	ticks: {
		report: {
			label: messages.message("tickResult"),
			for: "agents",
			gives: ["handIn", "lookAtGitHub"],
			atLeast: editor,
		},
	},
});

/** Refuses what a card can't show as it is: a tap on a suggestion makes it the person's word, so they have to see it all. */
export function mustBeSeen({ suggestions = [], link }: HandIn): void {
	const hidden = suggestions.find((each) => each.trim() === "" || !isAsSeen(each) || /:\/\/|\bwww\./i.test(each));
	if (hidden !== undefined)
		throw invalid(
			"args",
			`The result was not taken: a suggestion is one line of plain words, without a link or a sign nobody sees: ${JSON.stringify(hidden)}`,
		);
	if (link !== undefined && listedAs({ label: link, url: link }) === undefined)
		throw invalid("args", "The result was not taken: `link` is no address a card may open.");
}

/** Refuses a result that says nothing. */
export function mustSaySomething({ text, nothing_new: nothingNew }: HandIn): void {
	if (text.trim() !== "" || nothingNew === true) return;
	throw invalid("args", "The result was not taken: `text` is empty. Say `nothing_new: true` when there is nothing.");
}
