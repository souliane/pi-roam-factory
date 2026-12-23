// The counts of the score card in the store: written with the end of each tick, forgotten when nobody looks any more.

import { type ColumnsOf, eq, query, type Table, type Tx } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { FactoryId } from "./contract.ts";
import { counted, isForgotten, type Ticked } from "./score-count.ts";
import { type ScoreLine, Scores } from "./score-tables.ts";
import type { SessionLine } from "./tables.ts";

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

/** Notes the model that a session for `task` of a piece of work starts with; `null`: its place's. */
export async function noteModel(
	tx: Tx,
	scores: ScoreTable,
	{ factory, name, key, task }: Pick<SessionLine, "factory" | "name" | "key" | "task">,
	model: Pick<ModelChoice, "model" | "thinking"> | null,
): Promise<void> {
	const line = await tx.get(scores, { factory, name, key });
	if (line === undefined) return;
	const used = model === null ? null : { model: model.model, effort: model.thinking };
	tx.put(scores, { ...line, count: { ...line.count, models: { ...line.count.models, [task]: used } } });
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
