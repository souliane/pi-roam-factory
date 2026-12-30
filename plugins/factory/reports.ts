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

/** What the agent of such a session may do with it. */
const HANDS_IN = {
	report: { label: messages.message("tickReport"), for: "agents", gives: ["handIn", "names"], atLeast: editor },
} as const;

/** Twelve pages, each on a phone and on a desktop. */
const MOST_LOOKS = 24;

const FileInFolder = str({ min: 1, max: 1000 });

/** A page as the reviewer saw it, the pictures as files in its folder; `before` left out: a new page. */
const LOOK = {
	page: str({ min: 1, max: 300 }),
	what: str({ min: 1, max: 500 }),
	/** In pixels. */
	width: int({ min: 100, max: 4000 }),
	before: opt(FileInFolder),
	after: FileInFolder,
};

const Looks = arr(obj(LOOK), { max: MOST_LOOKS });

/** The answers of the factory's script in a page, as files in the folder of the review. */
const Checked = obj({ before: FileInFolder, after: FileInFolder });

/** `checked`: what the factory's script said in this page, as files; `before` for a new page: in one that was there. */
export const CheckedLooks = arr(obj({ ...LOOK, checked: opt(Checked) }), {
	max: MOST_LOOKS,
});

/** Faults the change brings to its pages (`engine/page-faults.ts`). */
export const NewFaults = arr(obj({ page: str(), width: int(), rule: str(), count: int(), at: arr(str()) }));

const FINDING = {
	file: opt(union([str({ max: 1000 }), nul()])),
	line: opt(union([int({ min: 1 }), nul()])),
	text: str({ min: 1, max: 8000 }),
	blocking: bool(),
	/** It describes a security weakness or exposed data: a person is told, nothing of it is posted. */
	private: opt(bool()),
	/** Said with `private`: a key, a password or a sign-in of a real account that others could have seen has to be replaced. */
	key_got_out: opt(bool()),
	/** No commit can repair it, only a person on GitHub: the description, a label, a setting. It never blocks. */
	for_person: opt(bool()),
};

/** What is wrong with a change, at a place in it or in the whole of it. */
export const Finding = obj(FINDING);

/** The whole new text of a pull request that the factory opened; `null`: the old one still holds, or isn't the factory's. */
const Description = union([str({ min: 1, max: 60_000 }), nul()]);

/** A place in the change, and what a stranger would find there. */
const Told = arr(
	obj({
		what: str({ min: 1, max: 2000 }),
		file: str({ min: 1, max: 1000 }),
		line: opt(union([int({ min: 1 }), nul()])),
	}),
	{ max: 100 },
);

/** What a change would tell the world, looked for before it is public. Each empty: nothing. */
const Tells = obj({
	/** About its owner, their projects, customers, machines or habits. */
	owner: Told,
	/** An example that isn't made up, or carries the name of something of theirs. */
	examples: Told,
	/** Of a weakness that is still open. */
	weakness: Told,
	/** What could not be read. */
	unread: Told,
});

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
const REVIEWED = {
	...FOUND,
	/** `again`: the earlier finding in another pull request, by its id in the facts, that is the same kind of mistake. */
	findings: arr(obj({ ...FINDING, again: opt(union([str({ max: 100 }), nul()])) }), { max: 100 }),
	seen: opt(CheckedLooks),
	/** Asked for where the facts hold `read_first`. */
	tells: opt(Tells),
	/** People's comments that may be met, by the facts, and are: with what shows it. */
	met: opt(arr(obj({ thread: str({ min: 1, max: 300 }), place: str({ min: 1, max: 1000 }) }), { max: 100 })),
	/** Why the factory's script could not run in the pages. */
	not_checked: opt(str({ min: 1, max: 2000 })),
	description: opt(Description),
};

export const ReviewReport = obj(REVIEWED);

/** The same as it is kept, with what the pages have that they didn't have before: counted here, never by its agent. */
export const KeptReview = obj({ ...REVIEWED, page_faults: opt(NewFaults) });

/** What a review found (see `ReviewReport`). */
export type ReviewReport = Static<typeof ReviewReport>;

/** In a review session: hands in its verdict. A later one replaces it until the session's run ended. */
export const ReviewKind = factoryPlugin.thing("review", {
	version: 8,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(ReviewReport) },
	ticks: HANDS_IN,
});

const { verdict, summary, findings } = FOUND;

const CHECK = { id: int(), less: bool(), why: str({ min: 1, max: 2000 }) };

/** What a second look found: mistakes with security and money, and whether the change has less checked than before. */
export const SecondReport = obj({
	verdict,
	summary,
	findings,
	/** For each of the facts' `weakened`. `words`, `where`: the order of the task that takes a test away, and its place. */
	checks: opt(arr(obj({ ...CHECK, words: opt(str({ max: 2000 })), where: opt(str({ max: 100 })) }), { max: 200 })),
});

/** The same as it is kept, with room for what the program adds to `summary` and `why`. */
export const KeptSecond = obj({
	verdict,
	summary: str({ min: 1 }),
	findings,
	checks: opt(arr(obj({ ...CHECK, why: str({ min: 1 }) }))),
});

/** In the session of a second look: hands in its verdict. */
export const SecondReviewKind = factoryPlugin.thing("second-review", {
	version: 4,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(SecondReport) },
	ticks: HANDS_IN,
});

/** Why there is nothing to build. */
export const NothingToDo = obj({ reason: str({ min: 1, max: 2000 }) });

/** The same as it is kept, beside `PullRequest`. */
export const NothingBuilt = obj({ nothing_to_do: str({ min: 1, max: 2000 }) });

/** The title and the text of the pull request the factory opens for a branch the agent pushed. */
export const PullRequest = obj({ title: str({ min: 1, max: 200 }), text: str({ min: 1, max: 60_000 }) });

/** How long what is said of others may be, with its heading. */
const OTHERS_MAX = 4000;

/** The same as its agent hands it in. `others`: how others solve it, a part of the text from then on if it looked. */
export const HandedPull = obj({
	title: str({ min: 1, max: 200 }),
	text: str({ min: 1, max: 60_000 - OTHERS_MAX - 100 }),
	/** Without it the server says what is missing: a repository's own instruction may not know it. */
	others: opt(str({ max: OTHERS_MAX })),
});

/** In a coding session: hands in the pull request's words, or says that this repository needs no change, and why. */
export const CodeKind = factoryPlugin.thing("code", {
	version: 3,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(HandedPull), nothingToDo: method(NothingToDo) },
	ticks: {
		report: {
			label: messages.message("tickReport"),
			for: "agents",
			gives: ["handIn", "nothingToDo", "names"],
			atLeast: editor,
		},
	},
});

/** A new title for work of which nothing is on GitHub yet; `null` or left out: the old one still holds. */
const NewTitle = union([str({ min: 1, max: 200, pattern: "^[^\\r\\n]+$" }), nul()]);

const AnswerList = arr(obj({ thread: union([str({ max: 300 }), nul()]), text: str({ min: 1, max: 8000 }) }), {
	max: 200,
});

/** What a repair answers: to a finding in its thread, or (`null`) to one of the facts' `remarks`. */
export const Answers = obj({
	answers: AnswerList,
	/** Left out: an earlier version's. */
	description: opt(Description),
	title: opt(NewTitle),
});

/** What a repair hands in: its answers, and in any case a word about the text of its pull request. */
export const RepairReport = obj({ answers: AnswerList, description: Description, title: opt(NewTitle) });

/** In a session that repairs a pull request: hands in its answers to the findings and the new text, which the factory posts. */
export const ShipKind = factoryPlugin.thing("ship", {
	version: 4,
	input: obj({}),
	state: NAMES,
	methods: { handIn: method(RepairReport) },
	ticks: HANDS_IN,
});
