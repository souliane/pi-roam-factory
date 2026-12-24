// The end of a session a plugin made: out of the lists, and later gone for good, with its transcript, the documents in it
// and its uploads. Both may run again at any time: what is done already is found done.
//
// Out of a plugin's reach, so it stays: what another Pi restored from a backup (Pi deletes the session from its own
// backup itself), and what a provider keeps of its model's calls. A scratch folder stays unless it is empty: a session
// that a person forked works in the same one.

import {
	ArchivedList,
	ArchivedPlace,
	type Context,
	type Ctx,
	type EpochMs,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineKeep, reachMachine, scratchRootOf } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson } from "./as-person.ts";

type Host = ServerRuntime["host"];

/** Takes `session` out of the lists; nothing when it is archived or gone. A person can still restore it. */
export function archiveSession(host: Host, session: SessionId, context: Context): Promise<void> {
	return host.root(async (ctx) => {
		if ((await stateOf(session, ctx)) !== "live") return;
		await (await moveIn(await parentOf(session, ctx), ctx)).archiveWorkspace(
			{ workspace: session, archived: true },
			ctx,
		);
	}, context);
}

/** Those of `sessions` that stand in the lists. */
export function listedOf(
	host: Host,
	sessions: readonly SessionId[],
	context: Context,
): Promise<ReadonlySet<SessionId>> {
	return host.root(async (ctx) => {
		const lines = await (await ctx.get(Things, {})).archivedOf({ workspaces: [...sessions] }, ctx);
		return new Set(lines.filter(({ archived }) => !archived).map(({ workspace }) => sessionOf(workspace)));
	}, context);
}

/** Whether a person has `session`, which stands in the lists, open now. Archived, it is shown to nobody. */
export function isOpen(host: Host, session: SessionId, context: Context): Promise<boolean> {
	return host.root(async (ctx) => {
		const { count } = await ctx.get(SessionPresence, { session });
		return (await until(count, () => true, ctx)) > 0;
	}, context);
}

/** A session to remove, whom it worked for, and where: `machine` as `workspace` knows it. */
export type Worked = {
	readonly session: SessionId;
	readonly person: PersonId;
	readonly workspace: WorkspaceId;
	readonly machine: MachineId;
};

/** Removes a session for good, archived or not. Rejects while its machine can't be reached: then it is to be run again. */
export async function removeSession(
	host: Host,
	keep: MachineKeep,
	{ session, person, workspace, machine }: Worked,
	context: Context,
): Promise<void> {
	// It becomes a part of a path below.
	if (!/^[A-Za-z0-9-]+$/.test(session)) throw new Error("no session to remove");
	await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const state = await stateOf(session, ctx);
		if (state !== "gone") {
			const parent =
				state === "live" ? await parentOf(session, ctx) : await archivedIn(host, person, session, context);
			await (await moveIn(parent, ctx)).removeWorkspace({ workspace: session }, ctx);
		}
		const reached = await reachMachine(things, keep, workspace, machine, ctx);
		if (reached !== undefined) await removeFolders(reached, session, ctx);
	}, context);
}

/** Removes what a session left on its machine: its uploads, and its scratch folder if nothing is in it. */
async function removeFolders(
	reached: NonNullable<Awaited<ReturnType<typeof reachMachine>>>,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const { env, uploads } = reached;
	const removed = await env.remove(`${uploads}/${session}`, { recursive: true, force: true }, ctx);
	if (!removed.ok) throw new Error(`The uploads of a session could not be removed: ${removed.error.message}`);
	const scratch = `${scratchRootOf(reached)}/${session}`;
	const inside = await env.listDir(scratch, ctx);
	if (inside.ok && inside.value.length === 0) await env.remove(scratch, { recursive: true, force: true }, ctx);
}

async function stateOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<"live" | "archived" | "gone"> {
	const [line] = await (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx);
	if (line === undefined) return "gone";
	return line.archived ? "archived" : "live";
}

/** Where the session is now: a person may have moved it. */
export async function parentOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<WorkspaceId> {
	const { parent } = (await ctx.get(Workspace, { workspace: session })).info.value;
	if (parent === null) throw new Error(`session ${session} is in no place`);
	return parent;
}

/** Where an archived session was. Pi tells that to people only, so it is asked as the one the session worked for. */
function archivedIn(host: Host, person: PersonId, session: SessionId, context: Context): Promise<WorkspaceId> {
	return asPerson(
		host,
		person,
		async (own) => (await own.get(ArchivedPlace, { workspace: session })).parent.value,
		context,
	);
}

/** When `session` was archived last, by whomever; `null`: it isn't archived. Asked as `person`, as above. */
export async function archivedAt(
	host: Host,
	person: PersonId,
	session: SessionId,
	context: Context,
): Promise<EpochMs | null> {
	if ((await host.root((ctx) => stateOf(session, ctx), context)) !== "archived") return null;
	const parent = await archivedIn(host, person, session, context);
	return asPerson(
		host,
		person,
		async (own) => {
			const archive = await own.get(ArchivedList, { workspace: parent, screen: `end-${session}` });
			const watching = await archive.list.watch(own);
			try {
				while (true) {
					const { rows, moreAfter } = archive.list.value;
					const row = rows.find(({ workspace }) => workspace === session);
					if (row !== undefined) return row.archivedAt;
					if (!moreAfter || archive.more === undefined) return null;
					await archive.more(own);
					await until(archive.list, (now) => now.rows.length !== rows.length || !now.moreAfter, own);
				}
			} finally {
				await watching.stop();
			}
		},
		context,
	);
}

/** What the server may do with what is right in `place`. */
export async function moveIn(place: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) {
	const move = withTicks(await ctx.get(Workspace, { workspace: place }), "move");
	if (move === undefined) throw new Error(`the server may not move what is in ${place}`);
	return move;
}
