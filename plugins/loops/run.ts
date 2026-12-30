// One run of a loop: a session with the instruction and the last results, watched until its end, and its result
// kept as a document. Every step may run again after a restart: what is done already is found, never done twice.

import {
	type Ctx,
	NO_WORKSPACE,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, OneThing, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import type { MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { fenced, isClosed, letDown, letNeededDown } from "../shared/fence/close.ts";
import { giveName, makeSession, tell } from "../shared/session.ts";
import { type Ended, followed, type WatchDesk } from "../shared/session-watch.ts";
import { wishText } from "./answer.ts";
import { briefOf, type Earlier } from "./brief.ts";
import { textOf } from "./document.ts";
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
	/** What the plugin that made the loop gives this run (`LoopFeed`). */
	readonly material?: string | undefined;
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
	const { run, loop } = asked;
	// An answer goes on in a session that is there: that is held in already, and what a person opened there since stays.
	const isOwn = run.session === NO_WORKSPACE || run.remains !== "gone";
	const { session, machine } = run.session === NO_WORKSPACE ? await newSession(host, desk, asked, ctx) : run;
	if (isOwn) await giveName(host, { person: run.person, title: loop.name, run: run.run }, session, ctx);
	if (await desk.halted(ctx)) return "stopped";
	if (isOwn) await fenced({ workspace: run.workspace, session, person: run.person, machine, isAlone: false }, ctx);
	else await letNeededDown(session, ctx);
	await giveResultThing(run, session, ctx);
	const at = { workspace: run.workspace, session, machine };
	const folder = await makeFolder(desk.machines(), at, ctx);
	await tellWork(asked, { session, isNew: isOwn, folder }, ctx);
	const ended = await followed(host, desk, { session, run: run.run, minutes: WORK_MINUTES, from: LOOPS }, ctx);
	await dropFolder(desk.machines(), at, ctx);
	return ended;
}

async function newSession(
	host: ServerRuntime["host"],
	desk: Desk,
	{ run, loop }: Asked,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Pick<RunLine, "session" | "machine">> {
	const { location } = loop;
	const { person, workspace } = run;
	const model = loop.model ?? (await thinksWith(workspace, ctx));
	const machine = location?.machine ?? (await startMachine(run, ctx));
	if (location === null && (await isClosed(workspace, ctx))) await letDown(workspace, [machine], ctx);
	const session = await makeSession(host, { person, workspace, title: loop.name, run: run.run, location, model }, ctx);
	await desk.made(session, machine, ctx);
	return { session, machine };
}

type To = { readonly session: SessionId; readonly isNew: boolean; readonly folder: string | undefined };

/** Gives the session the loop's instruction, or what a person answered on a card, as that person's message. */
async function tellWork(
	{ run, loop, earlier, material }: Asked,
	{ session, isNew, folder }: To,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const { wish, person, workspace } = run;
	if (wish === undefined)
		return tell(session, briefOf(loop.instruction, earlier, folder, material), run.run, LOOPS, ctx);
	const { document } = wish.about;
	// biome-ignore lint/plugin: a document that somebody deleted is told as gone.
	const text = isNew && document !== "" ? await textOf(workspace, document, ctx).catch(() => null) : null;
	const input = {
		text: wishText(wish, { isNew, text, folder }),
		author: { kind: "person", person, name: wish.by },
	} as const;
	await (await ctx.get(SessionControl, { session })).send({ ...input, requestId: run.run, whenBusy: "steer" }, ctx);
}

/** The machine a session works on that was given none: as the session's own make chooses it. */
async function startMachine({ workspace }: RunLine, ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	const { location } = await nearestDefaults(workspace, ctx);
	if (location?.kind === "folder") return location.location.machine;
	if (location?.kind === "scratch") return location.machine;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the one thing of the kind is a machine.
	return (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value as MachineId;
}

/** Puts the thing that takes the result into the session, once: one that is there takes the next one, too. */
async function giveResultThing({ person }: RunLine, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { list } = await ctx.get(ThingsList, { workspace: session, kind: ResultKind.name, from: "" });
	if ((await until(list, () => true, ctx)).rows.length > 0) return;
	const by = { kind: "person", person } as const;
	const made = { workspace: session, name: "Result", input: {}, by, key: `result ${session}` };
	await makeThing(await ctx.get(Things, {}), ResultKind, made, ctx);
}

/** How the session's last answer since run `run` began begins, for one that handed nothing in; `""`: it said nothing. */
export async function lastWords({ run, session }: RunLine, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	const { answers } = await (await ctx.get(SessionControl, { session })).answer({ entries: 20 }, ctx);
	// A run's id is a UUID of version 7: it says when it was made.
	const began = Number.parseInt(run.replaceAll("-", "").slice(0, 12), 16);
	return answers.filter(({ at }) => at >= began).at(-1)?.text ?? "";
}
