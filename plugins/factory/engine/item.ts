// A piece of work as it begins, and with what GitHub or its ticket says of it now.

import { titleForAgents } from "./facts.ts";
import { branchFor, kindOf } from "./identity.ts";
import type { Item } from "./shapes.ts";
import { type Issue, isPull, type Pull } from "./things.ts";

export function newItem(key: string, thing: Issue | Pull, now: string): Item {
	return {
		key,
		kind: kindOf(thing),
		number: thing.number,
		title: titleForAgents(thing),
		isByOutsider: !thing.trusted,
		url: thing.url,
		state: "found",
		head: isPull(thing) ? thing.head : null,
		branch: branchOf(thing),
		tries: 0,
		rounds: 0,
		repairs: 0,
		newestWord: "",
		lacksRepair: false,
		resumedAt: null,
		shown: null,
		askedAt: null,
		outdated: false,
		since: now,
		note: "",
		whyAside: null,
		secondTries: 0,
		asideAt: null,
		conflictAt: null,
		conflictRepairs: 0,
		broughtUpFrom: null,
		alsoAsked: null,
		weakened: [],
		secret: null,
		told: null,
		wishes: [],
		sentBack: null,
		visible: [],
		sensitive: [],
		asks: [],
		passedHead: null,
		found: [],
		taught: [],
		rule: null,
		forPerson: null,
		repairedHead: null,
		redAtRepair: false,
		setupFails: null,
		unsent: null,
		sent: null,
		leftovers: null,
	};
}

/** Its branch in this repository; `null`: a pull request out of a fork has none here, whatever it is called. */
function branchOf(thing: Issue | Pull): string | null {
	if (!isPull(thing)) return branchFor(thing);
	return thing.isOwnBranch ? thing.branch : null;
}

/** What GitHub or the ticket says now. The plugin writes a new ticket's line itself, and leaves the branch to us. */
export function asSeen(item: Item, thing: Issue | Pull): Item {
	const branch = isPull(thing) ? branchOf(thing) : (item.branch ?? branchOf(thing));
	return { ...item, title: titleForAgents(thing), isByOutsider: !thing.trusted, url: thing.url, branch };
}

/** `item` as it was stored: it says how things stood when it was looked at last. */
export function hasItsAuthorLeft({ isByOutsider }: Item, thing: Issue | Pull | null): boolean {
	return !isByOutsider && thing?.trusted === false;
}
