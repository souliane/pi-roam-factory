// What a session handed in through its tool, and what it means. The plugin reads it from its store and checks its shape.

import { faultInWords, type NewFault } from "./page-faults.ts";
import { type Lack, lackOf, lackOfSecond } from "./pass.ts";
import { tellsAWeakness, tellsOfAKeyThatGotOut } from "./privacy.ts";
import { type Finding, type Item, judges, type Look, type Run, type Verdict } from "./shapes.ts";

/** The answers of the factory's script in a page, before and after the change, as files in the folder of the review. */
export type Checked = { readonly before: string; readonly after: string };

/** What each session's tool hands in: the plugin's own shapes are checked against these. */
export type HandedIn = {
	readonly review: {
		readonly verdict: "pass" | "changes";
		readonly summary: string;
		readonly findings: readonly {
			readonly text: string;
			readonly blocking: boolean;
			readonly private?: boolean;
			readonly key_got_out?: boolean;
			readonly for_person?: boolean;
			/** The id of one of the facts' `earlier_findings`. */
			readonly again?: string | null;
			readonly file?: string | null;
			readonly line?: number | null;
		}[];
		readonly asked: Verdict["asked"];
		readonly proof?: readonly { readonly test: string; readonly fails_without: boolean; readonly guards?: string }[];
		readonly no_proof?: string;
		/** `id`: as in the facts it was given. */
		readonly weakened?: readonly { readonly id: number; readonly reason: string }[];
		readonly seen?: readonly (Omit<Look, "before"> & { readonly before?: string; readonly checked?: Checked })[];
		readonly not_seen?: string;
		/** What each page it saw has that it didn't have before, as the plugin counted it. */
		readonly page_faults?: readonly NewFault[];
		readonly not_checked?: string;
		readonly browser_tests?: Verdict["browserTests"];
		/** Of the facts' `findings` that may be met, those that are. */
		readonly met?: Verdict["met"];
		/** What the change would tell the world: from a review that comes before it is public. */
		readonly tells?: Tells;
		/** The new text of the pull request, with a pass; `null` or left out: the old one still holds. */
		readonly description?: string | null;
	};
	readonly second: Pick<HandedIn["review"], "verdict" | "summary" | "findings"> & {
		/** For each thing the change makes weaker about its own checks, by its `id` in the facts. */
		readonly checks?: readonly { readonly id: number; readonly less: boolean; readonly why: string }[];
	};
	readonly code:
		| { readonly kind: "nothing to do"; readonly reason: string }
		| ({ readonly kind: "pull request" } & PullWords);
	/** `description`, `title`: the new ones of the pull request; `null` or left out: the old one still holds. */
	readonly ship: {
		readonly answers: readonly Reply[];
		readonly description?: string | null;
		/** Counts only while nothing of the work is on GitHub. */
		readonly title?: string | null;
	};
};

type Told = readonly { readonly what: string; readonly file: string; readonly line?: number | null }[];

/** Each empty: the reviewer looked for it, and there is nothing. */
export type Tells = Readonly<Record<"owner" | "examples" | "weakness" | "unread", Told>>;

/** The title and the text of its pull request. */
export type PullWords = { readonly title: string; readonly text: string };

/** A reason instead of a repair. `thread`: the finding it answers; `null`: what a review says in its text. */
export type Reply = { readonly thread: string | null; readonly text: string };

export type Reported<T> = { readonly value: T; readonly fault?: undefined } | { readonly fault: string };

type Reviewed = Pick<Item, "head" | "weakened" | "visible">;

type How = {
	/** The change is an outsider's, so nobody ran it. */
	readonly nothingWasRun: boolean;
	/** Nothing of it is public yet, so it has to say what it would tell the world. */
	readonly isReadFirst: boolean;
	/** A second look says in a person's place whether less is checked afterwards. */
	readonly settlesChecks: boolean;
};

/** The verdict of a review of exactly `head`. */
export function verdictIn(run: Run, about: Reviewed, how: Partial<How> = {}): Reported<Verdict> {
	const { nothingWasRun = false, isReadFirst = false, settlesChecks = false } = how;
	if (!judged(run) || run.ended !== "finished" || run.report === null) return { fault: run.unreadable ?? "" };
	if (run.head === null || run.head !== about.head) return { fault: "The review was about another commit." };
	const { weakened, visible } = about;
	if (run.task === "second") return secondIn(run.head, run.report, settlesChecks ? weakened : []);
	const ids = weakened.map((_, i) => i + 1);
	const lack = lackOf(run.report, {
		nothingWasRun,
		isVisible: visible.length > 0,
		weakened: ids,
		shown: null,
		hasPageScript: false,
		isReadFirst,
	});
	return lack === null ? { value: verdictOf(run.head, run.report, weakened) } : { fault: faultOf(lack, weakened) };
}

/** `weakened`: what it says about in a person's place. */
function secondIn(
	head: string,
	{ checks = [], ...said }: HandedIn["second"],
	weakened: readonly string[],
): Reported<Verdict> {
	const ids = weakened.map((_, i) => i + 1);
	const lack = lackOfSecond({ checks, ...said }, ids);
	if (lack !== null) return { fault: faultOf(lack, weakened) };
	const its = ids.flatMap((id) => checks.filter((each) => each.id === id).slice(0, 1));
	const settled = its.map(({ less, why }) => ({ isLess: less, why: why.trim() }));
	return { value: { ...verdictOf(head, { ...said, asked: [] }, []), checks: settled } };
}

function faultOf({ what, about }: Lack, weakened: readonly string[] = []): string {
	return LACKING[what](
		what === "a reason for a weaker check" || what === "whether less is checked"
			? about.map((id) => weakened[Number(id) - 1] ?? id)
			: about,
	);
}

function judged(run: Run): run is Extract<Run, { task: "review" | "second" }> {
	return judges(run.task);
}

function verdictOf(head: string, report: HandedIn["review"], weakened: readonly string[]): Verdict {
	return {
		head,
		verdict: report.verdict,
		summary: report.summary,
		findings: [
			...report.findings.map(findingOf),
			...toldBy(report.tells),
			...(report.page_faults ?? []).map(findingOfPage),
		],
		asked: report.asked,
		proof: (report.proof ?? []).map(({ test, fails_without, guards }) => ({
			test,
			failsWithout: fails_without,
			guards: guards ?? null,
		})),
		noProof: report.no_proof ?? null,
		reasons: weakened.map((_, i) => report.weakened?.find(({ id }) => id === i + 1)?.reason.trim() ?? ""),
		seen: (report.seen ?? []).map(({ before, checked: _, ...look }) => ({ ...look, before: before ?? null })),
		notSeen: report.not_seen || null,
		browserTests: report.browser_tests ?? [],
		met: report.met ?? [],
		checks: [],
	};
}

function findingOf(found: HandedIn["review"]["findings"][number]): Finding {
	const { text, blocking, private: saysPrivate = false, for_person: isForPerson = false } = found;
	const { again = null, file = null, line = null } = found;
	const tellsIt = tellsOfAKeyThatGotOut(text);
	const isKeyOut = tellsIt || (saysPrivate && found.key_got_out !== false);
	return {
		text,
		blocking,
		isForPerson,
		// Also where the review forgot to say so.
		isPrivate: saysPrivate || tellsIt || tellsAWeakness(text),
		...(isKeyOut && { isKeyOut }),
		again,
		file,
		line,
	};
}

/** It holds nothing up: how often it is wrong on real pages isn't known yet, and a false alarm would cost rounds. */
function findingOfPage(fault: NewFault): Finding {
	const text = faultInWords(fault);
	return {
		text,
		blocking: false,
		isForPerson: false,
		isPrivate: false,
		again: null,
		file: null,
		line: null,
	};
}

/** What a coding session handed in; `null`: nothing. */
export function builtIn(run: Run): HandedIn["code"] | null {
	return run.task === "code" && run.ended === "finished" ? run.report : null;
}

/** What a repair answers instead of a change. */
export function repliesIn(run: Run): readonly Reply[] {
	return run.task === "ship" && run.ended === "finished" && run.report !== null ? run.report.answers : [];
}

const TELLS: Readonly<Record<keyof Tells, string>> = {
	owner: "It would tell strangers something private",
	examples: "An example that isn't made up, or carries a real name",
	weakness: "It would tell of a weakness that is still open",
	unread: "Nobody could read this, so it can't be made public",
};

/** Each a finding, so that a repair gets it like all others. None of it is on GitHub before it is gone. */
function toldBy(tells: Tells | undefined): Finding[] {
	if (tells === undefined) return [];
	return (["owner", "examples", "weakness", "unread"] as const).flatMap((kind) =>
		tells[kind].map(({ what, file, line }) =>
			findingOf({ file, line: line ?? null, text: `${TELLS[kind]}: ${what}`, blocking: true }),
		),
	);
}

const LACKING: Readonly<Record<Lack["what"], (about: Lack["about"]) => string>> = {
	"the end of the change": () => "The review passed it without reading the whole change.",
	"what can't be shown": (about) => `The review passed it though nobody could read these files: ${about.join("; ")}.`,
	"a finding that blocks": () => "The review wants changes and doesn't say which.",
	"the verdict changes": () => "The review passed it though something it found holds it up.",
	"what it tells the world": () => "The review doesn't say what the change would tell the world.",
	"what was asked for": () => "The review passed it without saying what was asked for.",
	"something asked for": (about) => `The review passed it though this isn't done: ${about.join("; ")}.`,
	"whether less is checked": (about) =>
		`The second look doesn't say whether less is checked by this: ${about.join(" ")}`,
	"a reason for a weaker check": (about) => `The review passed it without a reason for this: ${about.join(" ")}`,
	"what a test holds": (about) => `The review doesn't say what these tests hold: ${about.join("; ")}.`,
	"a finding only a person can settle": (about) =>
		`The review holds it up for what no commit can repair: ${about.join("; ")}.`,
	"a look at the pages": () => "The review passed it without a look at what people see.",
	"a check of the pages": () => "The review passed it without the factory's own check of its pages.",
	"a proof": () => "The review passed it without a test that fails without the change.",
};
