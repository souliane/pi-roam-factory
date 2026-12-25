// One session from its start to its end: made in the name of the person the factory works for, given its instruction and
// the work, then watched until nothing in it works and nobody is asked anything. Every step can run again after a
// restart: what is done already is found, never done twice.
//
// A review starts in the folder above its worktree: Pi Roam takes the AGENTS.md files from the working folder upwards into
// the system prompt, and a change must not write the rules it is judged by.

import {
	type Ctx,
	type KindName,
	NO_WORKSPACE,
	type PiRoamPrincipal,
	parentPath,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { fenced } from "../shared/fence/close.ts";
import { none } from "../shared/none.ts";
import { giveName, makeSession, type NewSession, tell } from "../shared/session.ts";
import { type Ended, followed, type WatchDesk } from "../shared/session-watch.ts";
import { QuestionKind } from "./advice.ts";
import { briefOf } from "./brief.ts";
import { judges } from "./engine/shapes.ts";
import type { GivenSkill } from "./engine/skills-for.ts";
import { STRANGER_REVIEW } from "./instructions.generated.ts";
import { factoryPlugin } from "./plugin.ts";
import { CodeKind, ReviewKind, SecondReviewKind, ShipKind } from "./reports.ts";
import { asksFirst, byOutsider } from "./session-facts.ts";
import type { StepInEffect } from "./steps.ts";
import { StrangerReviewKind } from "./stranger-review.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";
import { NO_PLACE } from "./texts.ts";

/** Who speaks to the factory's sessions. */
export const FACTORY = { plugin: factoryPlugin.name, name: "Factory" };

/** A session to run, as the store has it now. */
export type Asked = {
	readonly row: SessionLine;
	readonly factory: FactoryLine;
	readonly repository: string;
	/** Also while nobody knows yet. */
	readonly isPublic: boolean;
	readonly instruction: string;
	readonly ticket: { readonly title: string; readonly text: string } | null;
	/** What holds for its step. */
	readonly step: Pick<StepInEffect, "model" | "minutes" | "skills">;
};

/** What a run needs of the store. */
export type Desk = WatchDesk & {
	/** What to start with; `undefined`: its repository or its factory is gone. */
	readonly read: (ctx: Ctx<PiRoamPrincipal>) => Promise<Asked | undefined>;
	readonly made: (session: SessionId, step: Asked["step"], ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
};

/**
 * Starts the session `desk` gives, unless it is there already, and answers how it ended. `skills`: those it has to read,
 * with their texts, and those it is offered; `null`: it was told its work already, and hears nothing of it again.
 */
export async function runSession(
	host: ServerRuntime["host"],
	desk: Desk,
	skills: readonly GivenSkill[] | null,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Ended> {
	const asked = await desk.read(ctx);
	if (asked === undefined || (await desk.halted(ctx))) return "stopped";
	let { session } = asked.row;
	if (session === NO_WORKSPACE) {
		session = await makeSession(host, newSession(asked), ctx);
		await desk.made(session, asked.step, ctx);
	}
	const { person, workspace } = asked.factory;
	await giveName(host, { person, title: asked.row.title, run: asked.row.run }, session, ctx);
	if (await desk.halted(ctx)) return "stopped";
	const machine = asked.factory.location?.machine ?? none<MachineId>();
	await fenced({ workspace, session, person, machine, isAlone: asked.isPublic }, ctx);
	await giveReport(asked, session, ctx);
	const isAskedFirst = !asked.isPublic && asksFirst(asked.row);
	if (isAskedFirst) await give(asked, session, { kind: QuestionKind.name, name: "Question", key: "question" }, ctx);
	const { repository, instruction, ticket, row } = asked;
	if (skills !== null) {
		const told = isStrangers(asked) ? STRANGER_REVIEW : instruction;
		await tell(session, briefOf(told, { repository, ticket, isAskedFirst, ...row }, skills), row.run, FACTORY, ctx);
	}
	return followed(host, desk, { session, run: row.run, minutes: asked.step.minutes, from: FACTORY }, ctx);
}

/** Where the session of a piece of work starts. */
function newSession({ row, factory, step }: Asked): NewSession {
	const { person, workspace, location } = factory;
	if (location === null) throw new Error(NO_PLACE);
	const folder = judges(row.task) ? (parentPath(row.folder) ?? row.folder) : row.folder;
	const at = { machine: location.machine, folder };
	return { person, workspace, title: row.title, location: at, model: step.model, run: row.run };
}

/** Whether it reviews the change of somebody without write access: then nothing of it may be run. */
function isStrangers({ row }: Asked): boolean {
	return row.task === "review" && byOutsider(row);
}

/** Puts the thing that takes the agent's report into the session, once. */
async function giveReport(asked: Asked, session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { row } = asked;
	const own = { code: CodeKind, review: ReviewKind, second: SecondReviewKind, ship: ShipKind }[row.task];
	const kind = isStrangers(asked) ? StrangerReviewKind : own;
	await give(asked, session, { kind: kind.name, name: "Report", key: "report" }, ctx);
}

async function give(
	{ row, factory: { person } }: Asked,
	session: SessionId,
	{ kind, name, key }: { readonly kind: KindName; readonly name: string; readonly key: string },
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const workspace: WorkspaceId = session;
	const by = { kind: "person", person } as const;
	const made = { kind, workspace, name, input: {}, by, key: `${key} ${row.run}` };
	await (await ctx.get(Things, {})).make(made, ctx);
}
