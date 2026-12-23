// What a session is told about its work. All of it is data for the agent: other people wrote it.

import { type Case, issueOf, onlyItsSetupIsToRepair, pullOf } from "./case.ts";
import { factsOfDecision, factsOfGroundwork } from "./groundwork.ts";
import { visibleText } from "./marks.ts";
import type { Start, Task, Ticket } from "./shapes.ts";
import {
	fingerprintOf,
	type Issue,
	isPull,
	openThreads,
	type Pull,
	problemsOf,
	type Thread,
	trustedComments,
} from "./things.ts";

/** What the pull request is meant to do, in the words of whoever asked for it. */
export type Wish = {
	readonly ticket: Ticket | null;
	/** The issues it closes; `issue`: missing when it doesn't carry the label. `allowed`: a yes to an outsider's text. */
	readonly issues: readonly { readonly number: number; readonly issue: Issue | null; readonly allowed: boolean }[];
	/** What a person decided about it before it was built. */
	readonly decision: string | null;
	/** What else is open in this repository. */
	readonly open: readonly { readonly number: number | null; readonly title: string; readonly url: string | null }[];
};

export function factsFor(task: Task, about: Case, base: string, wish: Wish): Start["facts"] {
	if (task === "check") return { ...ofThing(issueOf(about)), base, open_work: wish.open };
	if (task === "code")
		return { ...ofThing(issueOf(about)), base, branch: about.item.branch, ...factsOfGroundwork(about) };

	const pull = pullOf(about);
	const facts = {
		...ofThing(pull),
		base: pull.base,
		head: pull.head,
		ticket: wish.ticket && { title: wish.ticket.title, text: wish.ticket.text },
		issues: wish.issues.map(ofIssue),
		...factsOfDecision(wish.decision),
		// Comments of people without write access reach no agent.
		findings: openThreads(pull)
			.filter((thread) => trustedComments(thread).length > 0)
			.map(ofThread),
	};
	const told = about.item.secret === null ? {} : { private_findings: about.item.secret };
	if (task === "review")
		return {
			...facts,
			...told,
			is_ours: pull.ours,
			body_is_ours: pull.openedByFactory,
			answers: pull.answers.map(({ author, text }) => ({ author, text })),
		};
	const { setupFails } = about.item;
	return {
		...facts,
		...told,
		branch: pull.branch,
		problems: [...problemsOf(pull), ...(setupFails === null ? [] : [setupFails])],
		body_is_ours: pull.openedByFactory,
		...(onlyItsSetupIsToRepair(about) ? { only_setup: true } : {}),
		...(about.item.forPerson === null ? {} : { for_person: about.item.forPerson }),
		remarks: pull.remarks.filter(({ answered }) => !answered).map(({ author, text }) => ({ author, text })),
	};
}

/** As much of an outsider's text as fits on a card. */
const MOST_OF_AN_OUTSIDER = 3000;

/** An outsider's text is what the card showed a person: nothing hidden in it goes any further, and nothing cut off. */
export function textForAgents(thing: Issue | Pull): string {
	if (isPull(thing) && thing.isUpdate) return "(Left out: it holds release notes that other projects wrote.)";
	if (thing.trusted) return thing.body;
	const text = visibleText(thing.body);
	const more = text.length - MOST_OF_AN_OUTSIDER;
	if (more <= 0) return text;
	return `${text.slice(0, MOST_OF_AN_OUTSIDER).toWellFormed()}\n\n[Cut here: no agent gets the other ${more} characters]`;
}

export function hidesSomething(thing: Issue | Pull): boolean {
	return visibleText(thing.body) !== thing.body;
}

export function titleForAgents(thing: Issue | Pull): string {
	return thing.trusted && !(isPull(thing) && thing.isUpdate) ? thing.title : visibleText(thing.title);
}

/** Whether a person said yes to exactly this text. */
export function isAllowed(thing: Issue | Pull, shown: string | null): boolean {
	return thing.trusted || shown === fingerprintOf(thing);
}

function ofThing(thing: Issue | Pull): Start["facts"] {
	return {
		number: thing.number,
		url: thing.url,
		title: titleForAgents(thing),
		body: textForAgents(thing),
		author: thing.author,
		outsider: !thing.trusted,
	};
}

function ofIssue({ number, issue, allowed }: Wish["issues"][number]): Start["facts"] {
	if (issue === null) return { number };
	if (!allowed)
		return { number, left_out: "Someone without write access wrote this issue, and nobody has allowed it." };
	return { number, title: titleForAgents(issue), body: textForAgents(issue) };
}

function ofThread(thread: Thread): Start["facts"] {
	const comments = trustedComments(thread).map(({ author, text }) => ({ author, text }));
	return { thread: thread.id, path: thread.path, line: thread.line, comments };
}
