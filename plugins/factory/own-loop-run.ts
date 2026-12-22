// One run of an own loop: a session with the instruction and the last results, watched until its end, and its result
// kept as a document. Every step may run again after a restart: what is done already is found, never done twice.

import { type Ctx, NO_WORKSPACE, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { type DocumentId, DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, OneThing, raiseAsServer, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { fenced, isClosed, letDown } from "./fence/close.ts";
import { type Earlier, ownBriefOf } from "./own-loop-brief.ts";
import { ResultKind } from "./own-loop-result.ts";
import type { OwnLoopLine, OwnRunLine } from "./own-loop-tables.ts";
import { OwnLoopNews } from "./own-loops.ts";

import { type Desk, giveName, makeSession } from "./session-run.ts";
import { tell } from "./session-tell.ts";
import { type Ended, followed } from "./session-watch.ts";
import { SESSION_MINUTES } from "./steps.ts";

/** A run with its loop, as the store has them now. */
export type OwnAsked = {
	readonly run: OwnRunLine;
	readonly loop: OwnLoopLine;
	/** What the runs before it handed in, the newest first. */
	readonly earlier: readonly Earlier[];
};

/** What a run needs of the store. */
export type OwnDesk = Omit<Desk, "read" | "made"> & {
	/** `undefined`: its loop is gone. */
	readonly read: (ctx: Ctx<PiRoamPrincipal>) => Promise<OwnAsked | undefined>;
	readonly made: (session: SessionId, machine: MachineId, ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
};

/** Starts the run's session, unless it is there already, and answers how it ended. */
export async function runOwnLoop(
	host: ServerRuntime["host"],
	desk: OwnDesk,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Ended> {
	const asked = await desk.read(ctx);
	if (asked === undefined || (await desk.halted(ctx))) return "stopped";
	const { run, loop, earlier } = asked;
	let { session, machine } = run;
	const named = { person: run.person, title: loop.name, run: run.run };
	if (session === NO_WORKSPACE) {
		// Cast: stored without the bounds the wire checked.
		const location = loop.location as { readonly machine: MachineId; readonly folder: string } | null;
		machine = location?.machine ?? (await startMachine(run, ctx));
		if (location === null && (await isClosed(run.workspace, ctx))) await letDown(run.workspace, [machine], ctx);
		session = await makeSession(host, { ...named, workspace: run.workspace, location, model: loop.model }, ctx);
		await desk.made(session, machine, ctx);
	}
	await giveName(host, named, session, ctx);
	if (await desk.halted(ctx)) return "stopped";
	await fenced({ workspace: run.workspace, session, person: run.person, machine }, ctx);
	await giveResultThing(run, session, ctx);
	await tell(session, ownBriefOf(loop.instruction, earlier), run.run, ctx);
	return followed(host, desk, { session, run: run.run, minutes: SESSION_MINUTES }, ctx);
}

/** The machine a session works on that was given none: as the session's own make chooses it. */
async function startMachine({ workspace }: OwnRunLine, ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	const { location } = await nearestDefaults(workspace, ctx);
	if (location?.kind === "folder") return location.location.machine;
	if (location?.kind === "scratch") return location.machine;
	// Cast: the one thing of the kind is a machine.
	return (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as MachineId;
}

/** Puts the thing that takes the result into the session, once. */
async function giveResultThing(
	{ person, run }: OwnRunLine,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const by = { kind: "person", person } as const;
	const made = { workspace: session, name: "Result", input: {}, by, key: `result ${run}` };
	await makeThing(await ctx.get(Things, {}), ResultKind, made, ctx);
}

/** Keeps the run's result as a document where the factory is; `undefined`: there is nothing to keep. */
export async function keepResult(
	{ run, workspace, person, result }: OwnRunLine,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<DocumentId | undefined> {
	if (result === null || result.nothingNew) return undefined;
	const by = { kind: "person", person } as const;
	const made = { workspace, name: result.title.slice(0, 200), input: { markdown: result.text }, by, key: run };
	return (await makeThing(await ctx.get(Things, {}), DocumentKind, made, ctx)).thing;
}

/** What a person is told about a run. */
export type News = { readonly run: OwnRunLine; readonly name: string; readonly text: string };

/** Puts the news into the person's Inbox, once. */
export async function tellPerson({ run, name, text }: News, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { document, session } = run;
	await raiseAsServer(
		await ctx.get(Things, {}),
		OwnLoopNews,
		{
			workspace: run.workspace,
			input: {
				name,
				text: text.slice(0, 1000),
				document: document === "" ? null : document,
				session: session === NO_WORKSPACE ? null : session,
			},
			why: name,
			by: { kind: "person", person: run.person },
			to: [run.person],
			key: run.run,
		},
		ctx,
	);
}
