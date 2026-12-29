// The counts of the score card in the store: written with the end of each tick, forgotten when nobody looks any more.

import { type ColumnsOf, eq, query, type Table, type Tx } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import { counted, isForgotten, type Ticked } from "./score-count.ts";
import { type ScoreLine, Scores } from "./score-tables.ts";

type ScoreTable = Table<ColumnsOf<typeof Scores>, ["factory", "name", "key"]>;

/** Counts what a tick did in repository `name`, in the tick's own transaction. */
export async function noteScore(
	tx: Tx,
	scores: ScoreTable,
	{ factory, name }: { readonly factory: FactoryId; readonly name: string },
	ticked: Ticked,
): Promise<void> {
	const lines = await linesOf(tx, scores, factory);
	const changed = counted(
		lines.filter((line) => line.name === name),
		ticked,
	);
	for (const line of lines) if (isForgotten(line, ticked.now)) tx.delete(scores, keyOf(line));
	for (const line of changed) tx.put(scores, line);
}

/** Forgets every count of a factory. */
export async function forgetScores(tx: Tx, scores: ScoreTable, factory: FactoryId): Promise<void> {
	for (const line of await linesOf(tx, scores, factory)) tx.delete(scores, keyOf(line));
}

async function linesOf(tx: Tx, scores: ScoreTable, factory: FactoryId): Promise<ScoreLine[]> {
	const lines: ScoreLine[] = [];
	const own = query(Scores).where((row) => eq(row.factory, factory));
	for await (const line of tx.rows(scores, own)) lines.push(line);
	return lines;
}

function keyOf({ factory, name, key }: ScoreLine) {
	return { factory, name, key };
}
