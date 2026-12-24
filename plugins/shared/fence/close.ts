// What keeps a session of ours to its work: it may read strangers' words, so it gets nothing private of the person's, and it
// reaches nobody else's agents nor they it.
//
// Nothing comes down to it but what is on a short list, so that whatever somebody adds further up later stays out as well:
// their instructions, connections, tools. Three things it gets of its own: the rules and skills of its repository without
// those of the home folder, and an agent network with nobody else in it.
//
// The factory's own place is made that way (`factory/place-server.ts`), and its sessions with it. For a factory that lives anywhere
// else each session is closed by itself, where a person's rules and skills made for that very place still count. Not for a
// public repository (`isAlone`): what its sessions make is for everybody.
//
// What still gets through is stopped at the call: `tools.ts`.

import {
	type Ctx,
	type KindName,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { A2A_SWITCHES, MessagesKind } from "@earendil-works/pi-roam/v1/agent-to-agent";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import { CodemodeKind } from "@earendil-works/pi-roam/v1/harness";
import { AgentsFilesKind, InstructionsKind, SkillsKind } from "@earendil-works/pi-roam/v1/prompt";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { QuestionsKind } from "../../inbox/contract.ts";

/** One of the things a closed place has of its own: a kind of which the nearest thing counts, and how ours is set. */
type Part = {
	readonly kind: { readonly kind: "thing"; readonly name: KindName };
	readonly name: string;
	readonly input: unknown;
	/** Whether a person's own thing of the kind nearer than Pi counts instead: they said there what agents get. */
	readonly choice: boolean;
};

export const FENCE: readonly Part[] = [
	{
		kind: AgentsFilesKind,
		name: "AGENTS.md files",
		input: { serverGlobal: false, machineGlobal: false, workingFolder: true },
		choice: true,
	},
	{ kind: SkillsKind, name: "Skills", input: { user: false, project: true }, choice: true },
	{ kind: MessagesKind, name: "Agent to agent", input: { disabled: [...A2A_SWITCHES, "manage"] }, choice: false },
];

/** What a session can't work without: a kind, or what implements one. Of the machines only its own come down. */
const NEEDED: readonly KindName[] = [
	ModelProvider.name,
	SessionDefaultsKind.name,
	CodingToolsKind.name,
	CodemodeKind.name,
	ContextToolsKind.name,
	// The plugin Inbox, through which it asks a person.
	QuestionsKind.name,
];

/** A session of ours, the place it is for, whom it works for and where. */
export type Fenced = {
	readonly workspace: WorkspaceId;
	readonly session: SessionId;
	readonly person: PersonId;
	readonly machine: MachineId;
	/** What it makes gets public: then nothing a person wrote for that very place reaches it either. */
	readonly isAlone: boolean;
};

type Own = Ctx<PiRoamPrincipal>;

/** Closes the fence around a session of ours in `workspace`, before it is told anything. */
export async function fenced({ workspace, session, person, machine, isAlone }: Fenced, ctx: Own): Promise<void> {
	const things = await ctx.get(Things, {});
	const pi = await things.pi({}, ctx);
	// Pi's own things of these kinds are fixed there, too.
	const counts = (from: WorkspaceId) => !isAlone && from !== pi;
	if (counts(workspace) && (await isClosed(workspace, ctx))) return letDown(workspace, [machine], ctx);

	await letDown(session, [machine], ctx);
	if (counts(workspace)) await show(session, InstructionsKind.name, ({ from }) => from === workspace, ctx);
	const by = { kind: "person", person } as const;
	for (const { kind, name, input, choice } of FENCE) {
		// The nearest is the last, and the one that counts; `null`: it is in the session already.
		const nearest = (await thingsAt(session, kind.name, ctx)).at(-1);
		if (nearest?.from === null) continue;
		const isTheirs = choice && nearest !== undefined && counts(nearest.from);
		if (isTheirs) await show(session, kind.name, ({ thing }) => thing === nearest.thing, ctx);
		else await things.make({ kind: kind.name, workspace: session, name, input, by }, ctx);
	}
}

/** Lets nothing come down to `place` but what is needed, and `machines`. Safe to repeat: what is new further up needs it. */
export async function letDown(place: WorkspaceId, machines: readonly MachineId[], ctx: Own): Promise<void> {
	const info = await until((await ctx.get(Workspace, { workspace: place })).info, () => true, ctx);
	if (info.present && info.showsThings) await (await hiding(place, ctx)).setShowsThings({ shown: false }, ctx);
	await letNeededDown(place, ctx);
	await show(place, Machine.name, ({ thing }) => machines.some((each) => each === thing), ctx);
}

/** Lets what every session needs, such as its models, come down to `place`, also what is new further up. */
export async function letNeededDown(place: WorkspaceId, ctx: Own): Promise<void> {
	for (const kind of NEEDED) await show(place, kind, () => true, ctx);
}

type Row = Awaited<ReturnType<typeof thingsAt>>[number];

/** Shows those things of `kind` from above that `isWanted` names. */
async function show(place: WorkspaceId, kind: KindName, isWanted: (row: Row) => boolean, ctx: Own): Promise<void> {
	const rows = (await thingsAt(place, kind, ctx)).filter((row) => row.from !== null && row.hidden && isWanted(row));
	if (rows.length === 0) return;
	const hide = await hiding(place, ctx);
	for (const { thing } of rows) await hide.hideThing({ thing, shown: true }, ctx);
}

/** What the server may hide at `place`. */
async function hiding(place: WorkspaceId, ctx: Own) {
	const hide = withTicks(await ctx.get(Workspace, { workspace: place }), "hide");
	if (hide === undefined) throw new Error("The server may not hide things here");
	return hide;
}

/** Whether `workspace` was made closed: all the parts of the fence live there, fixed. */
export async function isClosed(workspace: WorkspaceId, ctx: Own): Promise<boolean> {
	for (const { kind } of FENCE)
		if (!(await thingsAt(workspace, kind.name, ctx)).some(({ from, fixed }) => from === null && fixed)) return false;
	return true;
}

/** The things of `kind` at `workspace`: its own, and those that come down to it, hidden or not. */
async function thingsAt(workspace: WorkspaceId, kind: KindName, ctx: Own) {
	const listed = await (await ctx.get(ThingsList, { workspace, kind, from: "" })).list.watch(ctx);
	const { rows } = listed.value;
	await listed.stop();
	return rows;
}
