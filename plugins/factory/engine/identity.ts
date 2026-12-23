// What a piece of work is called: its key, its kind and its branch.

import { isRepairOfMain, repairBranch } from "./red-main.ts";
import type { Item, Ticket } from "./shapes.ts";
import { BRANCH_PREFIX, type Issue, isPull, type Pull, TICKET_BRANCH_PREFIX } from "./things.ts";

export function keyOf(thing: Issue | Pull, repository: string): string {
	return isPull(thing) ? `${repository}#${thing.number}` : thing.key;
}

/** A ticket is built like an issue. Someone with a role here wrote it. */
export function asIssue({ key, title, text }: Ticket, repository: string): Issue {
	return {
		kind: "issue",
		key: `${repository}#${key}`,
		number: null,
		title,
		url: null,
		body: text,
		author: null,
		trusted: true,
		editedAt: null,
		reopenedAt: null,
	};
}

/** The title of a ticket is private, and a branch is not. */
export function branchFor({ number, key, title }: Issue): string {
	if (isRepairOfMain(key)) return repairBranch(key);
	if (number === null) return TICKET_BRANCH_PREFIX + key.replace(/^.*#ticket:/, "").replace(/[^A-Za-z0-9]+/g, "-");
	const plain = title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
	const words = plain.match(/[a-z0-9]+/g) ?? [];
	return BRANCH_PREFIX + [number, ...words.slice(0, 5)].join("-");
}

export function kindOf(thing: Issue | Pull): Item["kind"] {
	if (isPull(thing)) return "pull";
	if (isRepairOfMain(thing.key)) return "main";
	return thing.number === null ? "ticket" : "issue";
}
