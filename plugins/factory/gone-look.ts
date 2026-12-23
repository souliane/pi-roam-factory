// What version 0.0.2 may have left of its look before building, which is gone since it saved nothing: a session that looks
// is stopped, a card about its doubts goes, and the work goes on as if nothing had been found. The states themselves are
// turned into today's when the store opens (`item-tables.ts`).

import { eq, type Tx } from "@earendil-works/pi-roam/v1";
import type { Task } from "./engine/shapes.ts";
import { halt, NONE, takeBack } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { SessionLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

const TASK: string = "check";
const CARD: string = "check";

/** Whether a session was started to look at a wish. */
export function isGoneLook({ task }: Pick<SessionLine, "task">): boolean {
	return task === TASK;
}

/** Clears away what is left of it. Safe to repeat, and nothing where there is none. */
export async function clearTheLook(parts: Parts, tx: Tx): Promise<void> {
	for (const { factory, name } of await parts.rows.everyRepository(tx)) {
		await takeBackDoubts(parts, tx, { factory, name });
		await stopLooks(parts, tx, { factory, name });
	}
	// Which skills it had stays there longer than its session.
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: a task of an earlier version is none of today's
	tx.deleteWhere(parts.rows.sessionSkills, (row) => eq(row.task, TASK as Task));
}

async function takeBackDoubts(parts: Parts, tx: Tx, at: At): Promise<void> {
	const { rows } = parts;
	for (const row of await rows.questionsAt(tx, at)) {
		const card: string = row.card;
		if (card !== CARD) continue;
		await takeBack(parts, tx, row);
		tx.update(rows.items, { ...at, key: row.key }, { request: NO_REQUEST });
	}
}

async function stopLooks(parts: Parts, tx: Tx, at: At): Promise<void> {
	const { rows } = parts;
	const looks = (await rows.sessionsAt(tx, at)).filter(isGoneLook);
	for (const row of looks) if (row.status !== "told") halt(parts, tx, row);
	const sessions = new Set(looks.map(({ session }) => session).filter((session) => session !== NONE));
	for (const { key, building } of await rows.itemsAt(tx, at))
		if (sessions.has(building)) tx.update(rows.items, { ...at, key }, { building: NONE });
}
