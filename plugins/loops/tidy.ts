// What is left of a loop's older runs, and what goes when. The newest run's session stays in the lists until the
// next run is over; then it is archived, and removed for good some days after its end. The results of the last ten runs
// stay, as documents. What somebody made theirs stays, whatever its age: a session they wrote in, moved or put away
// themselves, a document they changed, renamed or moved.

import {
	type Ctx,
	type EpochMs,
	epochPlus,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ChatEntry, type EntriesPage, type EntriesQuery } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson } from "../shared/as-person.ts";
import { archivedAt, parentOf } from "../shared/session-end.ts";
import { summaryOf } from "../shared/session-summary.ts";
import type { LoopLine, RunLine } from "./tables.ts";

/** How many results of a loop stay. */
const RESULTS_KEPT = 10;

const DAY = 86_400_000;

/**
 * One thing to do about a run: `archive` or `remove` its session, `drop-result`, its document; `trim`, its text that no
 * later run is given any more; `forget`, nothing is left of it.
 */
export type Chore = {
	readonly kind: "archive" | "remove" | "drop-result" | "trim" | "forget";
	readonly run: RunLine;
};

/** What is to be done now about `runs`, those of one list with something left; `loops`: the ones that are there. */
export function choresOf(
	runs: readonly RunLine[],
	loops: readonly Pick<LoopLine, "loop" | "results">[],
	keepDays: number,
	now: EpochMs,
): Chore[] {
	const over = runs.filter(({ status }) => status === "over").sort((a, b) => (a.run < b.run ? 1 : -1));
	// An answer goes on in the session of the run it answers.
	const atWork = new Set(runs.filter(({ status }) => status !== "over").map(({ session }) => session));
	return [...new Set(over.map(({ loop }) => loop))].flatMap((loop) => {
		const line = loops.find((each) => each.loop === loop);
		const mine = over.filter((run) => run.loop === loop);
		const own = mine.filter(({ wish }) => wish === undefined);
		const answers = mine.filter(({ wish }) => wish !== undefined);
		const shown = new Set(line?.results.map(({ run }) => run));
		const older = [...(line === undefined ? own : own.slice(1)), ...answers];
		const results = [own, answers].flatMap((each) =>
			each.filter(({ document }) => document !== "").slice(RESULTS_KEPT),
		);
		return [
			...older.filter(({ session }) => !atWork.has(session)).flatMap((run) => sessionChore(run, keepDays, now)),
			...results.map((run): Chore => ({ kind: "drop-result", run })),
			...older.filter(({ run }) => !shown.has(run)).flatMap((run) => rowChore(run, line === undefined)),
		];
	});
}

function sessionChore(run: RunLine, keepDays: number, now: EpochMs): Chore[] {
	if (run.remains === "gone" || run.remains === "kept") return [];
	if (epochPlus(run.endedAt, keepDays * DAY) <= now) return [{ kind: "remove", run }];
	return run.remains === "archived" ? [] : [{ kind: "archive", run }];
}

function rowChore(run: RunLine, loopIsGone: boolean): Chore[] {
	const { remains, document, result } = run;
	// The documents of a loop that is gone stay for good.
	if ((remains === "gone" || remains === "kept") && (document === "" || loopIsGone)) return [{ kind: "forget", run }];
	return result === null ? [] : [{ kind: "trim", run }];
}

/**
 * Whose session a run's is now: `ours`; a person's (`theirs`), who wrote in it, moved it elsewhere or archived it
 * themselves, also after they restored one that we had archived; or `gone`.
 */
export async function whoseIs(
	host: ServerRuntime["host"],
	{ person, session, workspace, remains, archivedAt: ours }: RunLine,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<"ours" | "theirs" | "gone"> {
	const [line] = await (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx);
	if (line === undefined) return "gone";
	if (!line.archived) {
		const isMoved = (await parentOf(session, ctx)) !== workspace;
		return isMoved || (await somebodyWroteIn(host, person, session, ctx)) ? "theirs" : "ours";
	}
	if (remains === "archiving") return "ours";
	return remains === "archived" && (await archivedAt(host, person, session, ctx)) === ours ? "ours" : "theirs";
}

/** The most pages of 100 entries that are looked through for a person's words. */
const PAGES_MAX = 100;

/** Whether a person wrote in `session`, which is in the lists. */
async function somebodyWroteIn(
	host: ServerRuntime["host"],
	person: PersonId,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<boolean> {
	const main = (await summaryOf(session, ctx))?.main;
	if (main === undefined) return false;
	return asPerson(
		host,
		person,
		async (own) => {
			const { entries } = await own.get(AgentConversation, { session, conversation: main });
			if (entries === undefined) throw new Error("souliane.loops: the server may not read this session");
			return hasPersons((from) => entries({ ...from, order: "descending", limit: 100 }, own));
		},
		ctx,
	);
}

type From = Pick<EntriesQuery, "maxEntry">;

/** Whether a person wrote one of the entries that `read` gives, the newest first. In doubt they did: then it stays. */
export async function hasPersons(read: (from: From) => Promise<EntriesPage>): Promise<boolean> {
	let from: From = {};
	for (let page = 0; page < PAGES_MAX; page += 1) {
		const { items, more } = await read(from);
		if (!items.every(isEntry) || items.some(isPersons)) return true;
		const last = items.at(-1);
		if (!more || last === undefined) return false;
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: entries are counted, so the number before one's is a bound.
		from = { maxEntry: (last.id - 1) as NonNullable<EntriesQuery["maxEntry"]> };
	}
	return true;
}

/** Whether a person wrote `entry`: to the agent, or in the chat beside it. */
function isPersons(entry: Entry): boolean {
	return entry.kind === ChatEntry.kind || inputAuthor(entry)?.kind === "person";
}

/** An entry of a transcript, as far as it is read here. */
type Entry = { readonly id: number; readonly kind: string; readonly data?: unknown };

function isEntry(value: unknown): value is Entry {
	if (typeof value !== "object" || value === null) return false;
	const { id, kind }: { id?: unknown; kind?: unknown } = value;
	return typeof id === "number" && typeof kind === "string";
}
