// Asking the engine for a factory: finds its machine in the name of the person it works for, gives the engine the way to
// start programs there, and answers what it said. Every way this can go wrong is a failure in plain words, never a throw.

import { type Context, type Reference, sleep, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	type MachineHost,
	type MachineKeep,
	machineAnswer,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { isClosed, letDown } from "../shared/fence/close.ts";
import { check } from "./engine/check.ts";
import { lookAtCode, proposeCode } from "./engine/code-repository.ts";
import { setUp } from "./engine/provision.ts";
import { readOnGitHub } from "./engine/read-work.ts";
import { repositories } from "./engine/repositories.ts";
import type { RunProgram } from "./engine/run.ts";
import { newestCopy, writeCopy } from "./engine/settings-copy.ts";
import type { Settings } from "./engine/shapes.ts";
import { newestSkillSet, readSkillSet } from "./engine/skill-set.ts";
import { skillsFor } from "./engine/skills-for.ts";
import { tick } from "./engine/tick.ts";
import type { Trouble } from "./engine/trouble.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { factoryPlugin } from "./plugin.ts";
import { programsOn } from "./programs.ts";
import { fullness } from "./room.ts";
import type { FactoryLine, RepositoryLine } from "./tables.ts";
import { NO_PLACE } from "./texts.ts";

/** What looks outside: at GitHub, where it also decides, and at the machine. */
export type Engine = {
	readonly tick: typeof tick;
	readonly check: typeof check;
	readonly repositories: typeof repositories;
	/** An issue or a pull request, for a chat. */
	readonly onGitHub: typeof readOnGitHub;
	/** Whether the machine has room for another session. */
	readonly fullness: typeof fullness;
	/** The repository that holds a factory's code. */
	readonly lookAtCode: typeof lookAtCode;
	readonly proposeCode: typeof proposeCode;
	/** The copy of its settings a factory keeps beside its clones. */
	readonly writeCopy: typeof writeCopy;
	readonly newestCopy: typeof newestCopy;
	/** Sets of skills, and what a session gets of them. */
	readonly newestSkillSet: typeof newestSkillSet;
	readonly readSkillSet: typeof readSkillSet;
	readonly skillsFor: typeof skillsFor;
	/** Gets a session's folder ready. */
	readonly setUp: typeof setUp;
};

/** The shipped engine. */
export const ENGINE: Engine = {
	tick,
	check,
	repositories,
	onGitHub: readOnGitHub,
	fullness,
	lookAtCode,
	proposeCode,
	writeCopy,
	newestCopy,
	newestSkillSet,
	readSkillSet,
	skillsFor,
	setUp,
};

/** The engine in use: the shipped one, unless another plugin brings one (the tests' plays GitHub, or whole answers). */
export const EngineInUse = factoryPlugin.registry<Engine, Engine>("engine", { version: 1 });

/** What a call needs of the server, read at each use. */
export type Reach = {
	readonly host: () => ServerRuntime["host"];
	readonly keep: () => MachineKeep;
	readonly engine: () => Engine;
};

/** Where a factory works, and in whose name. */
export type At = Pick<FactoryLine, "location" | "workspace" | "person">;

/** Has `ask` ask the engine on `factory`'s machine. */
export async function askEngine<T>(
	reach: Reach,
	factory: At,
	ask: (engine: Engine, run: RunProgram) => Promise<T>,
	context: Context,
): Promise<{ readonly kind: "answered"; readonly answer: T } | EngineFailure> {
	if (factory.location === null) return failure(NO_PLACE, false);
	try {
		const machine = await machineOf(reach, factory, context);
		if (machine === undefined) return failure("The machine in the settings can't be reached.", true);
		return { kind: "answered", answer: await ask(reach.engine(), await programsOn(machine, context)) };
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		return failure(wordsOf(error), mayHelp(error));
	}
}

/**
 * `factory`'s machine, reached in the name of the person it works for, who must still be allowed to use it; `undefined`:
 * none is chosen, or it can't be reached.
 */
export function machineOf(
	{ host, keep }: Pick<Reach, "host" | "keep">,
	{ location, workspace, person }: At,
	context: Context,
): Promise<MachineHost | undefined> {
	return host().root(async (ctx) => {
		if (location === null) return undefined;
		const things = await ctx.get(Things, {});
		await untilThere(things, workspace, ctx);
		const caller = { kind: "person", person } as const;
		let answer = await machineAnswer(things, workspace, location.machine, caller, ctx);
		if (answer === undefined && (await isClosed(workspace, ctx))) {
			// A closed place shows its machine only once somebody let it down: here, for a factory made with its place.
			await letDown(workspace, [location.machine], ctx);
			answer = await machineAnswer(things, workspace, location.machine, caller, ctx);
		}
		checkMachine(location.machine, caller, answer);
		return reachMachine(things, keep(), workspace, location.machine, ctx);
	}, context);
}

/**
 * Waits, a few seconds at most, until `workspace` is there: a factory made together with its place is written down, and
 * looks at its repositories, a moment before the place is.
 */
async function untilThere(things: Reference<typeof Things>, workspace: WorkspaceId, context: Context): Promise<void> {
	for (let looks = 0; looks < 50; looks += 1) {
		if ((await things.archivedOf({ workspaces: [workspace] }, context)).length > 0) return;
		await sleep(200, context);
	}
}

/** The settings the engine decides by. `settingsIn`: the repository they are kept in, if any. */
export function engineSettings(
	row: FactoryLine,
	{ picturesOnGitHub }: Pick<RepositoryLine, "picturesOnGitHub">,
	settingsIn: string | null,
): Settings {
	const { merge, check, label, agents, tries, keepDays, privateWords } = row;
	return {
		merge,
		check,
		label,
		agents,
		tries,
		keepDays,
		privateWords,
		picturesOnGitHub: picturesOnGitHub ?? null,
		settingsIn,
	};
}

/** The clone of `repository`: its own folder, else the one of its name below the settings' folder. */
export function cloneOf({ location }: FactoryLine, { repository, folder }: RepositoryLine): string {
	if (folder.startsWith("/")) return folder;
	const name = folder === "" ? repository.slice(repository.indexOf("/") + 1) : folder;
	return `${location?.folder.replace(/\/+$/, "") ?? ""}/${name}`;
}

/** What went wrong, as a person reads it. */
export function wordsOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** What `Trouble` calls itself: a class keeps no name of its own through a build. */
const TROUBLE: Trouble["name"] = "Trouble";

/** Whether trying again may help: trouble says it itself (by its name: another plugin's engine has its own class). */
function mayHelp(error: unknown): boolean {
	const isTrouble = error instanceof Error && error.name === TROUBLE;
	// biome-ignore lint/plugin: another plugin's engine may throw anything under that name
	return !(isTrouble && "retry" in error && error.retry === false);
}

function failure(text: string, retry: boolean): EngineFailure {
	return { kind: "failed", text, retry };
}
