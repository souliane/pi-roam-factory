// The facts of a session's work, kept as JSON with its row: what the engine said about it, and what this plugin notes there
// while the session runs. The agent gets all of it as data; here stands what this plugin itself reads.

import { isFoundHere } from "./engine/here.ts";
import type { Judged, Shown } from "./engine/pass.ts";
import type { SetUp, Works } from "./engine/provision.ts";
import { judges } from "./engine/shapes.ts";
import type { SessionLine } from "./tables.ts";

export type Facts = {
	readonly number?: number;
	readonly title?: string;
	readonly body?: string;
	/** Whether someone without write access wrote it. */
	readonly outsider?: boolean;
	/** What a person wrote on cards about this work. */
	readonly person_says?: readonly string[];
	/** After it a person is asked. */
	readonly last_try?: true;
	/** The issues a pull request closes; without a text one that isn't for the agent. */
	readonly issues?: readonly (Partial<IssueText> & {
		readonly number: number | null;
		readonly title?: string;
		/** Someone without write access wrote it, and a person allowed it. */
		readonly outsider?: true;
	})[];
	/** The ticket of a pull request's work. */
	readonly ticket?: { readonly title: string; readonly text: string } | null;
	/** What a repair is to remove. */
	readonly problems?: readonly string[];
	/** What a review found and keeps off GitHub. */
	readonly private_findings?: string;
	/** The open comments that a repair is to answer. */
	readonly findings?: readonly { readonly thread: string; readonly comments?: readonly { readonly text: string }[] }[];
	/** What a repair is to answer that was said of the whole pull request. */
	readonly remarks?: readonly { readonly text: string }[];
	/** What a review found that no commit can do. */
	readonly for_person?: string;
	/** The kinds of mistakes that reviews found again. */
	readonly lessons?: readonly unknown[];
	/** The factory wrote the text of the pull request. */
	readonly body_is_ours?: boolean;
	/** The branch it goes to. */
	readonly base?: string;
	/** GitHub's checks that haven't ended; there while any runs. */
	readonly running_checks?: readonly string[];
	/** Nothing of the change is public yet: this review comes first. */
	readonly read_first?: true;
	/** It publishes nothing itself: the factory sends its commit once it was read here. */
	readonly sent_by_factory?: true | "private";
	/** The file with what the red checks printed. */
	readonly check_logs?: string;
	/** Whether the factory may repair the pull request a review is of. */
	readonly is_ours?: boolean;
	/** Whether a repair is for nothing but a setup that failed: where that works after all, there is nothing to repair. */
	readonly only_setup?: boolean;
	/** What the change makes weaker about its own checks. */
	readonly weakened?: readonly { readonly id: number; readonly what: string }[];
	/** The files of the change that people see something of. */
	readonly visible?: readonly string[];
	/** The factory's script for the pages. */
	readonly page_check?: string;
	/** The file with the whole change, for the review of an outsider's. */
	readonly diff?: string;
	/** Ours: how much of that was shown so far, to the byte `to` without a gap. */
	readonly shown?: Shown & { readonly to: number };
	/** Ours: what became of the setup in its folder. */
	readonly setup?: SetupFacts;
};

/** `failed`: why. `isTask`: this work is to repair it. `works`: only this branch is to blame. */
export type SetupFacts = Pick<Extract<SetUp, { readonly kind: "ready" }>, "log"> & {
	readonly failed?: string;
	readonly isTask?: boolean;
	readonly works?: Works;
};

/** The text of an issue as an agent was given it. */
export type IssueText = { readonly number: number | null; readonly body: string };

type Work = Pick<SessionLine, "facts">;

export function factsOf({ facts }: Work): Facts {
	return JSON.parse(facts);
}

/** The facts of `work` with one of ours. */
export function withFact(work: Work, ours: Pick<Facts, "setup" | "shown">): string {
	return JSON.stringify({ ...factsOf(work), ...ours });
}

/** Whether someone without write access to the repository wrote what this work is about; also when nothing says who did. */
export function byOutsider(work: Work): boolean {
	return factsOf(work).outsider !== false;
}

/** The issues that an agent was given: its own one, or those that its pull request closes. */
export function issueTextsIn(work: Work): readonly IssueText[] {
	const { number = null, body = "", issues } = factsOf(work);
	if (issues === undefined) return [{ number, body }];
	return issues.flatMap(({ number: its, body: text }) => (text === undefined ? [] : [{ number: its, body: text }]));
}

/** The facts of `work` with its issues as they read now. */
export function withIssueTexts(work: Work, now: readonly IssueText[]): string {
	const facts = factsOf(work);
	const as = (number: number | null) => now.find((each) => each.number === number);
	const issues = facts.issues?.map((each) => ({ ...each, ...as(each.number) }));
	return JSON.stringify({ ...facts, ...(issues === undefined ? as(facts.number ?? null) : { issues }) });
}

/**
 * Whether its questions go to another agent first. Not where a stranger wrote something of it, where a person has said what
 * they want, or where it is the last try, which ends with a person. Nor where it has what a review keeps off GitHub: the
 * answer would stand in the pull request, and nothing knows those words from others.
 */
export function asksFirst(work: Work & Pick<SessionLine, "task">, isPublic: boolean): boolean {
	const facts = factsOf(work);
	const { issues = [], person_says, last_try } = facts;
	const hasStrangersText = byOutsider(work) || issues.some(({ outsider }) => outsider);
	const isForAPerson = person_says !== undefined || last_try !== undefined || hasWhatStaysHere(facts, isPublic);
	return !judges(work.task) && !hasStrangersText && !isForAPerson;
}

/** In a public repository GitHub gets no word of a review, so all that one found stays off it, however it is marked. */
function hasWhatStaysHere({ private_findings, findings = [], for_person, lessons }: Facts, isPublic: boolean): boolean {
	const isFound = findings.some(({ thread }) => isFoundHere(thread));
	const isOffInPublic = isFound || for_person !== undefined || lessons !== undefined;
	return private_findings !== undefined || (isPublic && isOffInPublic);
}

const NOTHING_SHOWN = { to: 0, isWhole: false, files: [] };

/** What a review's report is held against. */
export function judgedIn(work: Work): Judged {
	const { visible = [], weakened = [], shown = NOTHING_SHOWN, page_check, read_first } = factsOf(work);
	const outsider = byOutsider(work);
	return {
		// Nothing of a stranger's change is.
		nothingWasRun: outsider,
		isVisible: visible.length > 0,
		weakened: weakened.map(({ id }) => id),
		shown: outsider ? shown : null,
		hasPageScript: page_check !== undefined,
		isReadFirst: read_first === true,
	};
}

/** The facts of `work` once a piece of the change was shown: from byte `from` to byte `to`, `null`: its end. */
export function withPiece(
	work: Work,
	{ from, to, files }: { readonly from: number; readonly to: number | null; readonly files: readonly string[] },
): string {
	const { shown: before = NOTHING_SHOWN } = factsOf(work);
	const isNext = from <= before.to;
	const shown = {
		to: isNext ? Math.max(before.to, to ?? 0) : before.to,
		isWhole: before.isWhole || (isNext && to === null),
		files: [...new Set([...before.files, ...files])],
	};
	return withFact(work, { shown });
}

/** Why the setup of a session's folder failed, if it works on the branch the work goes to. */
export function setupFailureIn(work: Work): string | null {
	const works = factsOf(work).setup?.works;
	return works === undefined
		? null
		: `Its setup (.factory/setup) fails, and works on ${works.on}${works.isMissing ? `, which it doesn't have as that is now: merge ${works.on} into it first` : ": it broke that itself"}.`;
}

/** What a session's issue or pull request says on GitHub already; `""`: its work is a ticket, which is private. */
export function titleAndBodyIn(work: Work): string {
	const { number, title, body } = factsOf(work);
	return typeof number === "number" ? `${title}\n${body}` : "";
}
