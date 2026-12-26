// When a session can go: once its agent is done it leaves the lists, once its work is over it can be deleted. Pure
// functions over the rows as they are.

import { type EpochMs, NO_TIME, NO_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { DONE } from "./engine/shapes.ts";
import { DAY } from "./engine/time.ts";
import type { ItemLine } from "./item-tables.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";

/** Whether `item` is over: nobody works on it any more. */
export function isDone({ item }: Pick<ItemLine, "item">): boolean {
	return DONE.includes(item.state);
}

/** Whether its agent may still be told something: once it has handed in its report, nobody would read what it does then. */
export function mayBeTold({ status, report }: Pick<SessionLine, "status" | "report">): boolean {
	return status === "working" && report === "";
}

/** Whether its agent is still at it: it waits to begin, works, asks somebody, or is to be stopped. */
export function isAtWork({ status }: Pick<SessionLine, "status">): boolean {
	return status !== "ended" && status !== "told";
}

/** The sessions whose agent is done, whatever becomes of the work: these leave the lists. */
export function agentDoneIn(sessions: readonly SessionLine[]): SessionLine[] {
	const busy = new Set(sessions.filter(isAtWork).map(({ session }) => session));
	return sessions.filter(({ session }) => session !== NO_WORKSPACE && !busy.has(session));
}

/**
 * The sessions of a repository whose work is done: the engine knows how they ended, and all they worked on is over, the
 * issue and its pull request on the same branch alike. An item that is no longer listed is over too.
 */
export function overIn(sessions: readonly SessionLine[], items: readonly ItemLine[]): SessionLine[] {
	const open = items.filter((row) => !isDone(row));
	const keys = new Set(open.map(({ key }) => key));
	const branches = new Set(open.flatMap(({ item }) => (item.branch === null ? [] : [item.branch])));
	const at = (row: SessionLine) => keys.has(row.key) || (row.branch !== null && branches.has(row.branch));
	const busy = new Set(sessions.filter((row) => row.status !== "told" || at(row)).map(({ session }) => session));
	return sessions.filter((row) => row.status === "told" && !at(row) && !busy.has(row.session));
}

/** Whether a session whose work is over since `over` is to be deleted now; `keepDays` `undefined`: its factory is gone. */
export function isDue({ over, session }: SessionLine, keepDays: number | undefined, now: EpochMs): boolean {
	return over !== NO_TIME && session !== NO_WORKSPACE && over + (keepDays ?? 0) * DAY <= now;
}

/** Where a session is made and for whom, which its deletion needs: its row knows neither until then. */
export function placeOf(
	{ person, workspace, machine }: SessionLine,
	factory: FactoryLine | undefined,
): Pick<SessionLine, "person" | "workspace" | "machine"> {
	if (person !== "" || factory === undefined) return { person, workspace, machine };
	return {
		person: factory.person,
		workspace: factory.workspace,
		machine: factory.location?.machine ?? machine,
	};
}
