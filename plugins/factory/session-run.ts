// One session from its start to its end: made in the name of the person the factory works for, given its instruction and
// the work, then watched until nothing in it works and nobody is asked anything. Every step can run again after a
// restart: what is done already is found, never done twice.
//
// A review starts in the folder above its worktree: Pi Roam takes the AGENTS.md files from the working folder upwards into
// the system prompt, and a change must not write the rules it is judged by.

import {
	type Ctx,
	NO_WORKSPACE,
	type PersonId,
	type PiRoamPrincipal,
	parentPath,
	RolePlaces,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson } from "./as-person.ts";
import { briefOf, byOutsider } from "./brief.ts";
import { fenced, isClosed, letDown } from "./fence/close.ts";
import { STRANGER_REVIEW } from "./instructions.generated.ts";
import { none } from "./none.ts";
import { CodeKind, ReviewKind, ShipKind } from "./reports.ts";
import { tell } from "./session-tell.ts";
import { type Ended, followed, type WatchDesk } from "./session-watch.ts";
import type { StepInEffect } from "./steps.ts";
import { StrangerReviewKind } from "./stranger-review.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";
import { NO_PLACE } from "./texts.ts";

/** A session to run, as the store has it now. */
export type Asked = {
	readonly row: SessionLine;
	readonly factory: FactoryLine;
	readonly repository: string;
	readonly instruction: string;
	readonly ticket: { readonly title: string; readonly text: string } | null;
	/** What holds for its step. */
	readonly step: Pick<StepInEffect, "model" | "minutes">;
};

/** What a run needs of the store. */
export type Desk = WatchDesk & {
	/** What to start with; `undefined`: its repository or its factory is gone. */
	readonly read: (ctx: Ctx<PiRoamPrincipal>) => Promise<Asked | undefined>;
	readonly made: (session: SessionId, step: Asked["step"], ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
};

/** Starts the session `desk` gives, unless it is there already, and answers how it ended. */
export async function runSession(host: ServerRuntime["host"], desk: Desk, ctx: Ctx<PiRoamPrincipal>): Promise<Ended> {
	const asked = await desk.read(ctx);
	if (asked === undefined || (await desk.halted(ctx))) return "stopped";
	let { session } = asked.row;
	if (session === NO_WORKSPACE) {
		session = await makeSession(host, newSession(asked), ctx);
		await desk.made(session, asked.step, ctx);
	}
	await giveName(host, newSession(asked), session, ctx);
	if (await desk.halted(ctx)) return "stopped";
	const { person, workspace } = asked.factory;
	const machine = asked.factory.location?.machine ?? none<MachineId>();
	await fenced({ workspace, session, person, machine }, ctx);
	await giveReport(asked, session, ctx);
	const { repository, instruction, ticket, row } = asked;
	const told = isStrangers(asked) ? STRANGER_REVIEW : instruction;
	await tell(session, briefOf(told, { repository, ticket, ...row }), row.run, ctx);
	return followed(host, desk, { session, run: row.run, minutes: asked.step.minutes }, ctx);
}

/** A session to make: `location` left out, it works where a new session there starts. */
export type NewSession = {
	readonly person: PersonId;
	readonly workspace: WorkspaceId;
	readonly title: string;
	readonly location: { readonly machine: MachineId; readonly folder: string } | null;
	readonly model: FactoryLine["model"];
	/** The run it is for: it finds its session by it after a crash. */
	readonly run: string;
};

/**
 * Makes a session as the person it works for, or finds the one that was made for this run. Pi takes no key for a session,
 * so its name carries the run until somebody has written down which session it is (`giveName`).
 */
export async function makeSession(
	host: ServerRuntime["host"],
	{ person, workspace, title, location, model, run }: NewSession,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<SessionId> {
	const input = {
		...(location === null ? {} : { location: { kind: "folder", location } as const }),
		...(model === null ? {} : { model }),
	};
	// A closed place offers a model or a machine only once that was let down.
	if (await isClosed(workspace, ctx)) await letDown(workspace, location === null ? [] : [location.machine], ctx);
	return asPerson(
		host,
		person,
		async (own) => {
			const things = await own.get(Things, {});
			const name = nameWith(run, title);
			const places = await own.get(RolePlaces, {
				under: workspace,
				kind: SessionWorkspace.name,
				containers: false,
				makes: "",
				activity: false,
			});
			const before = (await until(places.list, () => true, own)).rows.find((row) => row.name === name);
			if (before !== undefined) return sessionOf(before.workspace);
			const by = { kind: "person", person } as const;
			const named = { workspace, name, input, by };
			return sessionOf((await makeWorkspace(things, SessionWorkspace, named, own)).workspace);
		},
		ctx,
	);
}

/** Gives a session its title, once it is written down whose it is. A name a person gave it stays. */
export function giveName(
	host: ServerRuntime["host"],
	{ person, title, run }: Pick<NewSession, "person" | "title" | "run">,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	return asPerson(
		host,
		person,
		async (own) => {
			const place = await own.get(Workspace, { workspace: session });
			if ((await until(place.info, () => true, own)).name !== nameWith(run, title)) return;
			await withTicks(place, "rename")?.setName({ name: title.slice(0, 200) }, own);
		},
		ctx,
	);
}

function nameWith(run: string, title: string): string {
	return `${title.slice(0, 150)} [${run}]`;
}

/** Where the session of a piece of work starts. */
function newSession({ row, factory, step }: Asked): NewSession {
	const { person, workspace, location } = factory;
	if (location === null) throw new Error(NO_PLACE);
	const folder = row.task === "review" ? (parentPath(row.folder) ?? row.folder) : row.folder;
	const at = { machine: location.machine, folder };
	return { person, workspace, title: row.title, location: at, model: step.model, run: row.run };
}

/** Whether it reviews the change of somebody without write access: then nothing of it may be run. */
function isStrangers({ row }: Asked): boolean {
	return row.task === "review" && byOutsider(row);
}

/** Puts the thing that takes the agent's report into the session, once. */
async function giveReport(asked: Asked, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { row, factory } = asked;
	const own = { code: CodeKind, review: ReviewKind, ship: ShipKind }[row.task];
	const kind = isStrangers(asked) ? StrangerReviewKind : own;
	const workspace: WorkspaceId = session;
	const by = { kind: "person", person: factory.person } as const;
	await (await ctx.get(Things, {})).make(
		{ kind: kind.name, workspace, name: "Report", input: {}, by, key: `report ${row.run}` },
		ctx,
	);
}
