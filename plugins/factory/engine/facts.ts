// What a session is told about its work. All of it is data for the agent: other people wrote it.

import { anAgentMaySettleItsChecks, type Case, issueOf, onlyItsSetupIsToRepair, pullOf } from "./case.ts";
import { isTheLastTry } from "./case-repairs.ts";
import { mayBeMet } from "./comments-met.ts";
import type { Earlier, Lesson } from "./lessons.ts";
import { visibleText } from "./marks.ts";
import { judges, type Start, type Task, type Ticket } from "./shapes.ts";
import {
	fingerprintOf,
	type Issue,
	isPull,
	openThreads,
	type Pull,
	problemsOf,
	type Thread,
	threadNeedsWork,
	trustedComments,
} from "./things.ts";

/** What the pull request is meant to do, in the words of whoever asked for it. */
export type Wish = {
	readonly ticket: Ticket | null;
	/** The issues it closes; `issue`: missing when it doesn't carry the label. `allowed`: a yes to an outsider's text. */
	readonly issues: readonly { readonly number: number; readonly issue: Issue | null; readonly allowed: boolean }[];
	/** What reviews of other pull requests found here. */
	readonly earlier: readonly Earlier[];
	/** The kinds of mistakes that came again in this one. */
	readonly lessons: readonly Lesson[];
	/** What people wrote about this work on cards, the oldest first. */
	readonly said: readonly string[];
};

/** Among a repair's problems while a person's words are still to be answered. */
export const SENT_BACK = "A person sent it back with what is to be changed.";

export function factsFor(task: Task, about: Case, base: string, wish: Wish): Start["facts"] {
	const said = whatWasSaid(task, about, wish);
	if (task === "code") return { ...ofThing(issueOf(about)), base, branch: about.item.branch, ...said };

	const pull = pullOf(about);
	// Its reviewer reads the title and the text, too: nothing of it is on GitHub yet.
	const facts = {
		...ofThing(pull),
		...ofWhatIsHere(task, about),
		base: pull.base,
		head: pull.head,
		// A red check says nothing of the others, which may still run.
		...(pull.checks === "running" || pull.runningChecks.length > 0 ? { running_checks: pull.runningChecks } : {}),
		ticket: wish.ticket && { title: wish.ticket.title, text: wish.ticket.text },
		issues: wish.issues.map(ofIssue),
		// Comments of people without write access reach no agent.
		findings: openThreads(pull)
			.filter((thread) => trustedComments(thread).length > 0)
			// A repair is asked for an answer to each, and one that has its answer would get the same again each time.
			.filter((thread) => judges(task) || threadNeedsWork(thread))
			.map((thread) => ({
				...ofThread(thread),
				...(mayBeSettledBy(task, about, thread) ? { may_be_met: true } : {}),
			})),
	};
	const told = about.item.secret === null ? {} : { private_findings: about.item.secret };
	return { ...facts, ...said, ...told, ...(task === "ship" ? ofRepair(about, wish) : ofReview(task, about, wish)) };
}

/** In a public repository GitHub gets no word of a reviewer, and what isn't ours is for its author to settle. */
function mayBeSettledBy(task: Task, about: Case, thread: Thread): boolean {
	return task === "review" && !about.isPublic && pullOf(about).ours && mayBeMet(thread);
}

function whatWasSaid(task: Task, about: Case, { said }: Wish): Start["facts"] {
	const { whyAside } = about.item;
	return {
		...(said.length === 0 ? {} : { person_says: said }),
		// Whoever judges the work does so without what others thought of it.
		...(whyAside === null || judges(task) ? {} : { earlier_try_ended: whyAside }),
		...(!judges(task) && isTheLastTry(about) ? { last_try: true } : {}),
	};
}

/** Of a pull request that is there already only the newest commit isn't on GitHub. */
function ofWhatIsHere(task: Task, { item: { unsent, kind }, isPublic }: Case): Start["facts"] {
	if (unsent === null) return {};
	return {
		...(task === "review" && isPublic ? { read_first: true } : {}),
		...(kind === "pull" ? {} : { number: null, url: null }),
	};
}

function ofReview(task: Task, about: Case, { earlier, lessons }: Wish): Start["facts"] {
	const { ours, openedByFactory, trusted, answers: all } = pullOf(about);
	const answers = all.map(({ author, text }) => ({ author, text }));
	if (task === "second") {
		const weakened = about.item.weakened.map((what, i) => ({ id: i + 1, what }));
		const more = anAgentMaySettleItsChecks(about) ? { weakened } : {};
		return { is_ours: ours, sensitive: about.item.sensitive, ...more, answers };
	}
	return {
		is_ours: ours,
		body_is_ours: openedByFactory,
		...(earlier.length === 0 || !trusted ? {} : { earlier_findings: earlier }),
		// Its repair was asked for a rule, so that belongs to the change.
		...(about.item.taught.length === 0 ? {} : { lessons }),
		answers,
	};
}

function ofRepair(about: Case, { lessons }: Wish): Start["facts"] {
	const pull = pullOf(about);
	const { setupFails, forPerson, sentBack } = about.item;
	const more = [setupFails, sentBack === "given" ? SENT_BACK : null];
	return {
		branch: pull.branch,
		problems: [...problemsOf(pull), ...more.filter((each) => each !== null)],
		body_is_ours: pull.openedByFactory,
		...(lessons.length === 0 ? {} : { lessons }),
		...(onlyItsSetupIsToRepair(about) ? { only_setup: true } : {}),
		...(forPerson === null ? {} : { for_person: forPerson }),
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
	const whose = issue.trusted ? {} : { outsider: true };
	return { number, title: titleForAgents(issue), body: textForAgents(issue), ...whose };
}

function ofThread(thread: Thread): Start["facts"] {
	const comments = trustedComments(thread).map(({ author, text }) => ({ author, text }));
	return { thread: thread.id, path: thread.path, line: thread.line, comments };
}
