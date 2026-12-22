// What is left of an own loop's older runs, and what goes when. The newest run's session stays in the lists until the
// next run is over; then it is archived, and removed for good some days after its end. The results of the last ten runs
// stay, as documents. A session somebody wrote in, or put away themselves, is theirs: it stays, whatever its age.

import {
	type Ctx,
	callerKeyOf,
	type EpochMs,
	epochPlus,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import type { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, ChatEntry, type SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson } from "./as-person.ts";
import type { OwnLoopLine, OwnRunLine } from "./own-loop-tables.ts";
import { archivedAt } from "./session-end.ts";

/** How many results of a loop stay. */
const RESULTS_KEPT = 10;

const DAY = 86_400_000;

/**
 * One thing to do about a run: `archive` or `remove` its session, `drop-result`, its document; `trim`, its text that no
 * later run is given any more; `forget`, nothing is left of it.
 */
export type Chore = {
	readonly kind: "archive" | "remove" | "drop-result" | "trim" | "forget";
	readonly run: OwnRunLine;
};

/** What is to be done now about `runs`, those of one factory with something left; `loops`: the ones that are there. */
export function choresOf(
	runs: readonly OwnRunLine[],
	loops: readonly Pick<OwnLoopLine, "loop" | "results">[],
	keepDays: number,
	now: EpochMs,
): Chore[] {
	const over = runs.filter(({ status }) => status === "over").sort((a, b) => (a.run < b.run ? 1 : -1));
	return [...new Set(over.map(({ loop }) => loop))].flatMap((loop) => {
		const line = loops.find((each) => each.loop === loop);
		const own = over.filter((run) => run.loop === loop);
		const shown = new Set(line?.results.map(({ run }) => run));
		const older = line === undefined ? own : own.slice(1);
		const results = own.filter(({ document }) => document !== "").slice(RESULTS_KEPT);
		return [
			...older.flatMap((run) => sessionChore(run, keepDays, now)),
			...results.map((run): Chore => ({ kind: "drop-result", run })),
			...older.filter(({ run }) => !shown.has(run)).flatMap((run) => rowChore(run, line === undefined)),
		];
	});
}

function sessionChore(run: OwnRunLine, keepDays: number, now: EpochMs): Chore[] {
	if (run.remains === "gone" || run.remains === "kept") return [];
	if (epochPlus(run.endedAt, keepDays * DAY) <= now) return [{ kind: "remove", run }];
	return run.remains === "archived" ? [] : [{ kind: "archive", run }];
}

function rowChore(run: OwnRunLine, loopIsGone: boolean): Chore[] {
	const { remains, document, result } = run;
	// The documents of a loop that is gone stay for good.
	if ((remains === "gone" || remains === "kept") && (document === "" || loopIsGone)) return [{ kind: "forget", run }];
	return result === null ? [] : [{ kind: "trim", run }];
}

/**
 * Whose session a run's is now: `ours`; a person's (`theirs`), who wrote in it or archived it themselves, also after they
 * restored one that we had archived; or `gone`.
 */
export async function whoseIs(
	host: ServerRuntime["host"],
	{ person, session, remains, archivedAt: ours }: OwnRunLine,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<"ours" | "theirs" | "gone"> {
	const [line] = await (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx);
	if (line === undefined) return "gone";
	if (!line.archived) return (await somebodyWroteIn(host, person, session, ctx)) ? "theirs" : "ours";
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
	const things = await ctx.get(Things, {});
	const [facts] = await things.factsOf({ rows: [session] }, ctx);
	// Cast: a session's row carries its kind's summary (`null` before the first).
	const main = (facts?.summary as SessionSummary | null | undefined)?.main;
	if (main === undefined) return false;
	return asPerson(
		host,
		person,
		async (own) => {
			const conversation = await own.get(AgentConversation, { session, conversation: main });
			let maxEntry: number | undefined;
			for (let page = 0; page < PAGES_MAX; page += 1) {
				const bound = maxEntry === undefined ? {} : { maxEntry: maxEntry as never };
				const read = await conversation.entries!({ ...bound, order: "descending", limit: 100 }, own);
				// Cast: the page's items are Durable's entries.
				const entries = read.items as { readonly id: number; readonly kind: string; readonly data?: unknown }[];
				if (entries.some((entry) => entry.kind === ChatEntry.kind || inputAuthor(entry)?.kind === "person"))
					return true;
				const last = entries.at(-1);
				if (!read.more || last === undefined) return false;
				maxEntry = last.id - 1;
			}
			// Too long to know: it stays.
			return true;
		},
		ctx,
	);
}

/** Removes a result's document; one that somebody moved elsewhere or removed is no longer ours to remove. */
export async function dropResult(
	workspace: WorkspaceId,
	document: DocumentId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const things = await ctx.get(Things, {});
	const asked = { workspace, thing: document, callerKey: callerKeyOf({ kind: "server" }) };
	if ((await things.answerOf(asked, ctx)) === null) return;
	const move = withTicks(await ctx.get(Workspace, { workspace }), "move");
	if (move === undefined) throw new Error("souliane.factory: the server may not remove a document here");
	await move.removeThing({ thing: document }, ctx);
}
