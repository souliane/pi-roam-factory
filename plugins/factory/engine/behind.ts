// What stands behind a piece of work: the issue or the ticket it was asked for in, and what people wrote about that.

import { type Case, issueOf } from "./case.ts";
import { closing } from "./description.ts";
import { isAllowed, type Wish } from "./facts.ts";
import { asIssue, branchFor } from "./identity.ts";
import { earlierThan, lessonsOf } from "./lessons.ts";
import { type Private, tellsAWeakness } from "./privacy.ts";
import type { Item, PullToOpen, Seen, Ticket, TickInput } from "./shapes.ts";
import { type Issue, isPull, type Pull, type Repository } from "./things.ts";

export function ticketOf(branch: string | null, tickets: readonly Ticket[], { name }: Repository): Ticket | null {
	return tickets.find((each) => branchFor(asIssue(each, name)) === branch) ?? null;
}

type Known = Pick<Seen, "repository" | "issues"> & {
	readonly tickets: readonly Ticket[];
	readonly items: ReadonlyMap<string, Item>;
};

export function wishBehind({ item, thing }: Case, { repository, issues, tickets, items }: Known): Wish {
	const closes = thing !== null && isPull(thing) ? thing.closes : [];
	const all = [...items.values()];
	// What was written about the issue or the ticket holds for its pull request, too.
	const behind = item.kind === "pull" ? all.filter(isBehind(item.branch, closes)) : [];
	return {
		said: [...behind, item].flatMap(({ wishes }) => wishes),
		ticket: ticketOf(item.branch, tickets, repository),
		earlier: earlierThan(item, all),
		lessons: [...lessonsOf(item, all).values()],
		issues: closes.map((number) => {
			const issue = issues.find((each) => each.number === number) ?? null;
			const known = items.get(`${repository.name}#${number}`);
			// While the card is open, `shown` says what was asked about, not what was allowed.
			const allowed = known === undefined || known.state === "asked" ? null : known.shown;
			return { number, issue, allowed: issue !== null && isAllowed(issue, allowed) };
		}),
	};
}

export function pullToOpen(
	about: Case,
	{ title, text }: { readonly title: string; readonly text: string },
): PullToOpen {
	const { item } = about;
	const issue = issueOf(about);
	return {
		item,
		title,
		body: closing(text, issue.number === null ? [] : [issue.number]),
		branch: item.branch ?? "",
		weaknessIsPublic: issue.number !== null && tellsAWeakness(`${issue.title}\n${issue.body}`),
	};
}

/** Whether a piece of work is what the pull request on `branch`, which closes these issues, was opened for. */
export function isBehind(branch: string | null, closes: readonly number[]): (item: Item) => boolean {
	return ({ kind, branch: its, number }) =>
		kind !== "pull" && ((branch !== null && its === branch) || (number !== null && closes.includes(number)));
}

/** The work that was read here and brought exactly this commit: the pull request's own repair, or what it was opened for. */
export function whoseCommitItIs(item: Item, thing: Issue | Pull | null, items: readonly Item[]): readonly Item[] {
	if (item.kind !== "pull" || thing === null || !isPull(thing)) return [];
	if (item.sent === thing.head) return [item];
	const isIts = isBehind(item.branch, []);
	return items.filter((each) => isIts(each) && each.sent === thing.head);
}

/** What may not be posted in this repository. */
export function privateFor({ settings, tickets, items }: TickInput, { isPublic }: Repository): Private {
	return {
		words: isPublic ? settings.privateWords : [],
		tickets,
		said: items.flatMap(({ wishes }) => wishes),
		isAmongUs: !isPublic,
	};
}
