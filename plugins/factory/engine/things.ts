// What is read from GitHub, and the plain questions about it. Times are ISO texts, as GitHub sends them.

import { createHash } from "node:crypto";
import { isAnswer, isReview } from "./marks.ts";

export const BRANCH_PREFIX = "factory/";
export const TICKET_BRANCH_PREFIX = "factory/ticket-";
export const REPAIR_BRANCH_PREFIX = "factory/red-";
/** Several finished pieces of work in one pull request. */
export const LANDING_PREFIX = "factory/landing-";

export type Checks = "green" | "red" | "running" | "none";
export type MergeState = "clean" | "conflict" | "behind" | "blocked" | "unknown";
export type Ending = "merged" | "closed";

export type Repository = {
	readonly name: string;
	readonly url: string;
	readonly defaultBranch: string;
	/** The person signed in to gh. */
	readonly viewer: string;
	readonly viewerName: string;
	readonly viewerEmail: string;
	readonly mayWrite: boolean;
	readonly isPublic: boolean;
	readonly mergeMethod: string;
	/** How several commits are merged so that each stays one. */
	readonly mergeEach: string;
	/** The newest commit of the default branch. */
	readonly newest: Pick<Pull, "head" | "checks" | "redChecks" | "endsUnseen">;
};

export type Comment = {
	readonly author: string;
	/** Its author may write to the repository. */
	readonly trusted: boolean;
	readonly text: string;
	/** When it was written; an edit changes nothing about that. */
	readonly at: string;
};

/** A reviewer's text that asks for changes. An answer to it is a comment on the pull request. */
export type Remark = {
	readonly author: string;
	readonly text: string;
	readonly at: string;
	readonly answered: boolean;
};

/** Comments on one place of the change. */
export type Thread = {
	readonly id: string;
	readonly path: string;
	readonly line: number | null;
	readonly resolved: boolean;
	readonly byFactory: boolean;
	readonly comments: readonly Comment[];
};

/** Something to build: an issue on GitHub, or a ticket written in the factory (no number, no page). */
export type Issue = {
	readonly kind: "issue";
	readonly key: string;
	readonly number: number | null;
	readonly title: string;
	readonly url: string | null;
	readonly body: string;
	readonly author: string | null;
	readonly trusted: boolean;
	readonly editedAt: string | null;
	/** Whoever changed its text last may write to the repository. Left out: nobody looked. */
	readonly isTheirWord?: boolean;
	readonly reopenedAt: string | null;
	/** The open ones that GitHub says it is blocked by, as `#8` or `acme/bakery#8`. Left out: nobody looked. */
	readonly blockedBy?: readonly string[];
};

export type Pull = {
	readonly kind: "pull";
	readonly number: number;
	readonly title: string;
	readonly url: string;
	readonly body: string;
	readonly author: string;
	readonly trusted: boolean;
	readonly ours: boolean;
	/** GitHub's own bot keeps packages up to date with it. Its text is made of other projects' release notes. */
	readonly isUpdate: boolean;
	/** The factory opened it, and wrote its text. */
	readonly openedByFactory: boolean;
	/** It carries the label. */
	readonly handedOver: boolean;
	readonly draft: boolean;
	readonly head: string;
	readonly branch: string;
	/** The branch is in the repository itself. A fork may have one of any name. */
	readonly isOwnBranch: boolean;
	readonly base: string;
	readonly checks: Checks;
	readonly redChecks: readonly string[];
	/** Those that haven't ended, as far as GitHub names them. */
	readonly runningChecks: readonly string[];
	/** `checks` is `running` though GitHub's sum of them says otherwise, so the sum needn't change when they are done. */
	readonly endsUnseen?: true;
	/** The runs of its red checks on GitHub, if each of them was cancelled; else empty. */
	readonly cancelledRuns: readonly number[];
	readonly mergeState: MergeState;
	/** It changes no file. */
	readonly isEmpty: boolean;
	readonly needsApproval: boolean;
	readonly changesRequested: boolean;
	/** The issues of this repository that its merge closes. */
	readonly closes: readonly number[];
	readonly threads: readonly Thread[];
	readonly remarks: readonly Remark[];
	readonly answers: readonly Comment[];
	readonly editedAt: string | null;
	readonly openedAt?: string;
	/** Why the factory leaves it alone. */
	readonly leftAlone: string | null;
};

/** `head`: null when GitHub has the pull request no longer. */
export type PullNow = { readonly ending: Ending | null; readonly head: string | null };

/** The pull request that work on a branch became. */
export type PullBehind = {
	readonly number: number;
	readonly author: string | null;
	readonly head: string;
	readonly wasMerged: boolean;
	/** The branch is in the repository itself, not in a fork. */
	readonly isOwnBranch: boolean;
};

export function isPull(thing: Issue | Pull): thing is Pull {
	return thing.kind === "pull";
}

/** Changes with every change of the text or the head, also with one that was taken back. */
export function fingerprintOf(thing: Issue | Pull): string {
	const head = isPull(thing) ? [thing.head] : [];
	const texts = [...head, thing.title, thing.body, thing.editedAt ?? ""];
	return createHash("sha256").update(JSON.stringify(texts)).digest("hex");
}

export function isFromATicket(pull: Pull): boolean {
	return pull.branch.startsWith(TICKET_BRANCH_PREFIX);
}

export function openThreads(pull: Pull): readonly Thread[] {
	return pull.threads.filter((thread) => !thread.resolved);
}

export function trustedComments(thread: Thread): readonly Comment[] {
	return thread.comments.filter((comment) => comment.trusted);
}

/** Open ones in which nobody who may write to the repository has said a word. A merge doesn't wait for them: it asks. */
export function strangersThreads(pull: Pull): readonly Thread[] {
	return openThreads(pull).filter((thread) => !thread.byFactory && trustedComments(thread).length === 0);
}

function isAnswered(thread: Thread): boolean {
	const last = trustedComments(thread).at(-1);
	return last !== undefined && isAnswer(last.text);
}

export function threadNeedsWork(thread: Thread): boolean {
	return !thread.resolved && !isAnswered(thread) && trustedComments(thread).length > 0;
}

/** Its last word is a person's, and no answer has met it: a comment of theirs, or what they wrote below a finding of ours. */
export function waitsForAnAnswer(thread: Thread): boolean {
	const isTheirs = !thread.byFactory || trustedComments(thread).at(-1) !== thread.comments[0];
	return isTheirs && threadNeedsWork(thread);
}

/** What people with write access wrote, on a line or in a review, and no answer has met. */
export function unansweredWords({ threads, remarks }: Pull): readonly Pick<Comment, "author" | "text" | "at">[] {
	const onLines = threads.filter(waitsForAnAnswer).flatMap((thread) => trustedComments(thread).slice(-1));
	return [...onLines, ...remarks.filter(({ text, answered }) => !answered && !isReview(text))];
}

/** When the last of them was written; empty: there is none. */
export function newestWordOf(pull: Pull): string {
	const times = unansweredWords(pull).map(({ at }) => at);
	return times.sort().at(-1) ?? "";
}

/** What is wrong with the head itself, whatever a review says. */
export function problemsOf(pull: Pull): readonly string[] {
	const problems = pull.checks === "red" ? pull.redChecks.map((check) => `This check fails: ${check}`) : [];
	if (pull.checks === "red" && problems.length === 0) problems.push("The checks fail.");
	if (pull.mergeState === "conflict") problems.push(`It conflicts with ${pull.base}.`);
	if (pull.mergeState === "behind")
		problems.push(`It is behind ${pull.base}, and the repository wants it up to date.`);
	return problems;
}

export function needsWork(pull: Pull): boolean {
	return (
		problemsOf(pull).length > 0 ||
		pull.remarks.some((remark) => !remark.answered) ||
		pull.threads.some(threadNeedsWork)
	);
}
