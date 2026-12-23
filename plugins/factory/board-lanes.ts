// How the Board's lines fall into its lanes: a ticket's lines stay together, in the lane of the one that is most urgent.

import { LANES, type Lane, laneOf, type Ticket, type WorkItem } from "./contract.ts";
import type { Turn } from "./turn.ts";

/** What a lane lists: a line of its own, or a ticket with its lines in every repository, the most urgent first. */
export type Entry =
	| { readonly kind: "line"; readonly item: WorkItem }
	| { readonly kind: "ticket"; readonly ticket: Ticket; readonly items: readonly WorkItem[] };

export type Lanes = Readonly<Record<Lane, readonly Entry[]>>;

/** `items` in lanes, in their order but for what is to be done first; a line whose ticket isn't among `tickets` stands alone. */
export function lanesOf(items: readonly WorkItem[], tickets: readonly Ticket[]): Lanes {
	const known = new Map(tickets.map((ticket) => [ticket.ticket, ticket]));
	const lanes: Record<Lane, Entry[]> = { you: [], working: [], github: [], done: [] };
	const seen = new Set<string>();
	for (const item of items) {
		const ticket = item.ticket === null ? undefined : known.get(item.ticket);
		if (ticket === undefined) {
			lanes[laneOf(item)].push({ kind: "line", item });
			continue;
		}
		if (seen.has(ticket.ticket)) continue;
		seen.add(ticket.ticket);
		const own = items.filter((each) => each.ticket === ticket.ticket).sort((a, b) => urgency(a) - urgency(b));
		lanes[laneOf(own[0] ?? item)].push({ kind: "ticket", ticket, items: own });
	}
	for (const lane of LANES) lanes[lane].sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)));
	return lanes;
}

function isFirst(entry: Entry): boolean {
	return entry.kind === "line" ? entry.item.turn === "first" : entry.items.some(({ turn }) => turn === "first");
}

/** What somebody said of all `items`; `null` also while they differ. */
export function turnOf(items: readonly WorkItem[]): Turn {
	const turn = items[0]?.turn ?? null;
	return items.every((item) => item.turn === turn) ? turn : null;
}

function urgency(item: WorkItem): number {
	return LANES.indexOf(laneOf(item));
}

/** A line's name over all repositories: its repository, and its number when it has one. */
export function nameKey({ repository, key }: WorkItem): string {
	return `${repository} ${key}`;
}
