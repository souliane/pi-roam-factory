// The turn of a piece of work, as a person says it on the Board. It stands on the lines alone: a look at GitHub that began
// before the press knows nothing of it and can't take it back.

import type { Implementation, Tx } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import { isDone } from "./endings.ts";
import { MOST_SECOND_TRIES } from "./engine/case-repairs.ts";
import type { ItemLine } from "./item-tables.ts";
import type { FactoryStore } from "./own.server.ts";
import { askNow } from "./question-jobs.ts";
import { refused } from "./refused.ts";
import { tellSoon } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { Turn } from "./turn.ts";

type Members = Pick<Implementation<typeof FactoryStore>, "askNow" | "setTurn" | "setTicketTurn">;

export function turnMembers(parts: Parts): Members {
	const { rows, tx } = parts;
	return {
		askNow: ({ factory, repository, key }, ctx) =>
			askNow(parts, { factory, name: repository.toLowerCase(), key }, ctx),
		setTurn: ({ factory, repository, key, turn }, ctx) =>
			tx(async (own) => {
				const all = await rows.itemsAt(own, { factory, name: repository.toLowerCase() });
				const line = all.find((each) => each.key === key);
				if (line === undefined || isDone(line)) throw refused("notOpen");
				if (turn === "first" && waitsForACard(line)) throw refused("cardAsks");
				await turned(parts, own, sameWork(all, line), turn);
				return null;
			}, ctx),
		setTicketTurn: ({ factory, ticket, turn }, ctx) =>
			tx(async (own) => {
				const lines = (await openWork(parts, own, factory)).filter((each) => each.ticket === ticket);
				if (lines.length === 0) throw refused("notOpen");
				await turned(parts, own, lines, turn);
				return null;
			}, ctx),
	};
}

async function openWork({ rows }: Parts, tx: Tx, factory: FactoryId): Promise<readonly ItemLine[]> {
	const all = await rows.repositoriesOf(tx, factory);
	const lines = await Promise.all(all.map(({ name }) => rows.itemsAt(tx, { factory, name })));
	return lines.flat().filter((line) => !isDone(line));
}

/** To put it first would do nothing: it was tried again as often as it is without a person. */
export function waitsForACard({ item }: ItemLine): boolean {
	return item.state === "aside" && item.secondTries >= MOST_SECOND_TRIES;
}

/** `line` with all open work on its branch: an issue and its pull request are one thing to a person. */
export function sameWork(all: readonly ItemLine[], line: ItemLine): readonly ItemLine[] {
	const { branch } = line.item;
	return all.filter((each) => each === line || (branch !== null && each.item.branch === branch && !isDone(each)));
}

export async function turned(parts: Parts, tx: Tx, lines: readonly ItemLine[], turn: Turn): Promise<void> {
	const { rows, pulse } = parts;
	for (const { factory, name, key, item } of lines) {
		tx.update(rows.items, { factory, name, key }, { turn: turn ?? "" });
		await lookSoon(parts, tx, { factory, name }, item.kind === "pull" ? ["review", "ship"] : ["code"]);
	}
	pulse.beat();
}

/** Those of `loops` that are on have something new to go by. */
async function lookSoon(parts: Parts, tx: Tx, at: At, loops: readonly string[]): Promise<void> {
	for (const loop of loops)
		if ((await tx.get(parts.rows.loops, { factory: at.factory, loop }))?.on) await tellSoon(parts, tx, at, loop);
}
