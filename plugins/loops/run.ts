// One run of a loop: a session with the instruction and the last results, watched until its end, and its result
// kept as a document. Every step may run again after a restart: what is done already is found, never done twice.

import { type Ctx, NO_WORKSPACE, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, OneThing, raiseAsServer, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import type { MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { fenced, isClosed, letDown } from "../shared/fence/close.ts";
import { giveName, makeSession, tell } from "../shared/session.ts";
import { type Ended, followed, type WatchDesk } from "../shared/session-watch.ts";
import { briefOf, type Earlier } from "./brief.ts";
import { LoopNews } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";
import { ResultKind } from "./result.ts";
import { dropFolder, makeFolder } from "./run-folder.ts";
import type { LoopLine, RunLine } from "./tables.ts";
import { thinksWith } from "./thinks-with.ts";

/** Who speaks to the sessions. */
const LOOPS = { plugin: loopsPlugin.name, name: "Loops" };

/** How long a run may work, the time it waits for a person left out. */
const WORK_MINUTES = 240;

/** A run with its loop, as the store has them now. */
export type Asked = {
	readonly run: RunLine;
	readonly loop: LoopLine;
	/** What the runs before it handed in, the newest first. */
	readonly earlier: readonly Earlier[];
};

/** What a run needs of the store. */
export type Desk = WatchDesk & {
	/** `undefined`: its loop is gone. */
	readonly read: (ctx: Ctx<PiRoamPrincipal>) => Promise<Asked | undefined>;
	readonly machines: () => MachineKeep;
	readonly made: (session: SessionId, machine: MachineId, ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
};

/** Starts the run's session, unless it is there already, and answers how it ended. */
export async function runLoop(host: ServerRuntime["host"], desk: Desk, ctx: Ctx<PiRoamPrincipal>): Promise<Ended> {
	const asked = await desk.read(ctx);
	if (asked === undefined || (await desk.halted(ctx))) return "stopped";
	const { run, loop, earlier } = asked;
	let { session, machine } = run;
	const named = { person: run.person, title: loop.name, run: run.run };
	if (session === NO_WORKSPACE) {
		const { location } = loop;
		const model = loop.model ?? (await thinksWith(run.workspace, ctx));
		machine = location?.machine ?? (await startMachine(run, ctx));
		if (location === null && (await isClosed(run.workspace, ctx))) await letDown(run.workspace, [machine], ctx);
		session = await makeSession(host, { ...named, workspace: run.workspace, location, model }, ctx);
		await desk.made(session, machine, ctx);
	}
	await giveName(host, named, session, ctx);
	if (await desk.halted(ctx)) return "stopped";
	await fenced({ workspace: run.workspace, session, person: run.person, machine, isAlone: false }, ctx);
	await giveResultThing(run, session, ctx);
	const at = { workspace: run.workspace, session, machine };
	const folder = await makeFolder(desk.machines(), at, ctx);
	await tell(session, briefOf(loop.instruction, earlier, folder), run.run, LOOPS, ctx);
	const ended = await followed(host, desk, { session, run: run.run, minutes: WORK_MINUTES, from: LOOPS }, ctx);
	await dropFolder(desk.machines(), at, ctx);
	return ended;
}

/** The machine a session works on that was given none: as the session's own make chooses it. */
async function startMachine({ workspace }: RunLine, ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	const { location } = await nearestDefaults(workspace, ctx);
	if (location?.kind === "folder") return location.location.machine;
	if (location?.kind === "scratch") return location.machine;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the one thing of the kind is a machine.
	return (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as MachineId;
}

/** Puts the thing that takes the result into the session, once. */
async function giveResultThing({ person, run }: RunLine, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const by = { kind: "person", person } as const;
	const made = { workspace: session, name: "Result", input: {}, by, key: `result ${run}` };
	await makeThing(await ctx.get(Things, {}), ResultKind, made, ctx);
}

/** What a person is told about a run. */
export type News = { readonly run: RunLine; readonly name: string; readonly text: string };

/** Puts the news into the person's Inbox, once. */
export async function tellPerson({ run, name, text }: News, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { document, session } = run;
	await raiseAsServer(
		await ctx.get(Things, {}),
		LoopNews,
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
