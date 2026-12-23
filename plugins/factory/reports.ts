// What a session's agent may tell the factory, and the only way it can: a thing the factory puts into the session it starts,
// whose one method takes the report. Only that session's agents hold it, so no other session can report; the worker
// facet gives them its tool while they do. The agent's word is no result: the engine reads GitHub again either way.

import {
	arr,
	bool,
	editor,
	int,
	map,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";

/** The names the session starts everything under, for its shell's environment (`names-hook.ts`). */
const NAMES = { names: map(str()) };

/** Twelve pages, each on a phone and on a desktop. */
const MOST_LOOKS = 24;

/** Pages as the reviewer saw them, the pictures as files in its folder; `before` left out: a new page. */
export const Looks = arr(
	obj({
		page: str({ min: 1, max: 300 }),
		what: str({ min: 1, max: 500 }),
		/** In pixels. */
		width: int({ min: 100, max: 4000 }),
		before: opt(str({ min: 1, max: 1000 })),
		after: str({ min: 1, max: 1000 }),
	}),
	{ max: MOST_LOOKS },
);

/** What is wrong with a change, at a place in it or in the whole of it. */
export const Finding = obj({
	file: opt(union([str({ max: 1000 }), nul()])),
	line: opt(union([int({ min: 1 }), nul()])),
	text: str({ min: 1, max: 8000 }),
	blocking: bool(),
	/** It describes a security weakness or exposed data: a person is told, nothing of it is posted. */
	private: opt(bool()),
	/** No commit can repair it, only a person on GitHub: the description, a label, a setting. It never blocks. */
	for_person: opt(bool()),
});

/** The whole new text of a pull request that the factory opened; `null`: the old one still holds, or isn't the factory's. */
const Description = union([str({ min: 1, max: 60_000 }), nul()]);

const FOUND = {
	verdict: oneOf("pass", "changes"),
	/** One or two sentences: what was looked at and what came out. */
	summary: str({ min: 1, max: 4000 }),
	findings: arr(Finding, { max: 100 }),
	/** Each thing that was asked for, whether it is done, and where that was seen: a test, a run, a page. */
	asked: arr(obj({ what: str({ min: 1, max: 1000 }), done: bool(), how: str({ min: 1, max: 2000 }) }), { max: 100 }),
	/** The change's tests that were run on the code without the change; `guards`: what one holds that passes there too. */
	proof: opt(
		arr(
			obj({
				test: str({ min: 1, max: 1000 }),
				fails_without: bool(),
				guards: opt(str({ min: 1, max: 1000 })),
			}),
			{ max: 200 },
		),
	),
	/** Why no test is possible. */
	no_proof: opt(str({ min: 1, max: 2000 })),
	/** For each thing in the facts' `weakened`: why it is right. */
	weakened: opt(arr(obj({ id: int(), reason: str({ min: 1, max: 2000 }) }), { max: 200 })),
	/** The pages the change touches. */
	seen: opt(Looks),
	/** Why there was nothing to see. */
	not_seen: opt(str({ min: 1, max: 2000 })),
	browser_tests: opt(arr(obj({ test: str({ min: 1, max: 1000 }), passed: bool() }), { max: 200 })),
};

/** What the review of a stranger's change found: its text is the stranger's own. */
export const StrangersReport = obj(FOUND);

/** What a review found; `description` left out: the text of the pull request still holds, or isn't the factory's. */
export const ReviewReport = obj({ ...FOUND, description: opt(Description) });

/** What a review found (see `ReviewReport`). */
export type ReviewReport = Static<typeof ReviewReport>;

/** In a review session: hands in its verdict. A later one replaces it until the session's run ended. */
export const ReviewKind = factoryPlugin.thing("review", {
	version: 4,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(ReviewReport) },
	ticks: {
		report: { label: messages.message("tickReport"), for: "agents", gives: ["handIn", "names"], atLeast: editor },
	},
});

/** Why there is nothing to build. */
export const NothingToDo = obj({ reason: str({ min: 1, max: 2000 }) });

/** The same as it is kept, beside `PullRequest`. */
export const NothingBuilt = obj({ nothing_to_do: str({ min: 1, max: 2000 }) });

/** The title and the text of the pull request the factory opens for a branch the agent pushed. */
export const PullRequest = obj({ title: str({ min: 1, max: 200 }), text: str({ min: 1, max: 60_000 }) });

/** In a coding session: hands in the pull request's words, or says that this repository needs no change, and why. */
export const CodeKind = factoryPlugin.thing("code", {
	version: 2,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(PullRequest), nothingToDo: method(NothingToDo) },
	ticks: {
		report: {
			label: messages.message("tickReport"),
			for: "agents",
			gives: ["handIn", "nothingToDo", "names"],
			atLeast: editor,
		},
	},
});

/** What a check before building found: whether the wish still makes sense, and what its builder should know. */
export const CheckReport = obj({
	verdict: oneOf("go", "done", "differently", "wait", "unclear"),
	/** One or two sentences a person can decide by. */
	why: str({ min: 1, max: 1500 }),
	/** The other way, or what comes first. */
	instead: opt(union([str({ max: 1000 }), nul()])),
	context: arr(
		obj({
			from: str({ min: 1, max: 300 }),
			what: str({ min: 1, max: 1000 }),
			url: opt(union([str({ max: 2000 }), nul()])),
		}),
		{ max: 10 },
	),
	could_not_read: arr(str({ min: 1, max: 500 }), { max: 20 }),
});

/** In a session that looks at a wish before anyone builds it: hands in what it found. */
export const CheckKind = factoryPlugin.thing("check", {
	version: 1,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(CheckReport) },
	ticks: {
		report: { label: messages.message("tickReport"), for: "agents", gives: ["handIn", "names"], atLeast: editor },
	},
});

const AnswerList = arr(obj({ thread: union([str({ max: 300 }), nul()]), text: str({ min: 1, max: 8000 }) }), {
	max: 200,
});

/** What a repair answers: to a finding in its thread, or (`null`) to one of the facts' `remarks`. */
export const Answers = obj({
	answers: AnswerList,
	/** Left out: an earlier version's. */
	description: opt(Description),
});

/** What a repair hands in: its answers, and in any case a word about the text of its pull request. */
export const RepairReport = obj({ answers: AnswerList, description: Description });

/** In a session that repairs a pull request: hands in its answers to the findings and the new text, which the factory posts. */
export const ShipKind = factoryPlugin.thing("ship", {
	version: 3,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(RepairReport) },
	ticks: {
		report: { label: messages.message("tickReport"), for: "agents", gives: ["handIn", "names"], atLeast: editor },
	},
});
