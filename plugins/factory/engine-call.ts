// Asking the engine for a factory: finds its machine in the name of the person it works for, gives the engine the way to
// start programs there, and answers what it said. Every way this can go wrong is a failure in plain words, never a throw.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import type { MachineHost, MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { machineFor } from "../shared/programs.ts";
import { rulesTouched, ruleText } from "./engine/advice.ts";
import { check } from "./engine/check.ts";
import { glance } from "./engine/glance.ts";
import { setUp } from "./engine/provision.ts";
import { readOnGitHub } from "./engine/read-work.ts";
import { repositories } from "./engine/repositories.ts";
import type { RunProgram } from "./engine/run.ts";
import type { Settings } from "./engine/shapes.ts";
import { newestSkillSet, readSkillSet } from "./engine/skill-set.ts";
import { skillsFor } from "./engine/skills-for.ts";
import { tick } from "./engine/tick.ts";
import type { Trouble } from "./engine/trouble.ts";
import { askedFrom } from "./engine/when-asked.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { factoryPlugin } from "./plugin.ts";
import { programsOn } from "./programs.ts";
import { roomOf } from "./room.ts";
import type { FactoryLine, RepositoryLine } from "./tables.ts";
import { NO_PLACE } from "./texts.ts";

/** What looks outside: at GitHub, where it also decides, and at the machine. */
export type Engine = {
	readonly tick: typeof tick;
	/** What is new on GitHub, for many repositories at once. */
	readonly glance: typeof glance;
	readonly check: typeof check;
	readonly repositories: typeof repositories;
	/** An issue or a pull request, for a chat. */
	readonly onGitHub: typeof readOnGitHub;
	/** Whether the machine has room for another session. */
	readonly room: typeof roomOf;
	/** Sets of skills, and what a session gets of them. */
	readonly newestSkillSet: typeof newestSkillSet;
	readonly readSkillSet: typeof readSkillSet;
	readonly skillsFor: typeof skillsFor;
	/** Gets a session's folder ready. */
	readonly setUp: typeof setUp;
	/** What of a change in a folder a person looks at. */
	readonly rulesTouched: typeof rulesTouched;
	/** A rule file of a repository, for the words another agent says stand there. */
	readonly ruleText: typeof ruleText;
	/** When a person is asked. */
	readonly askedFrom: typeof askedFrom;
};

/** The shipped engine. */
export const ENGINE: Engine = {
	tick,
	glance,
	check,
	repositories,
	onGitHub: readOnGitHub,
	room: roomOf,
	newestSkillSet,
	readSkillSet,
	skillsFor,
	setUp,
	rulesTouched,
	ruleText,
	askedFrom,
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
	ask: (engine: Engine, run: RunProgram, machine: MachineHost) => Promise<T>,
	context: Context,
): Promise<{ readonly kind: "answered"; readonly answer: T } | EngineFailure> {
	if (factory.location === null) return failure(NO_PLACE, false);
	try {
		const machine = await machineOf(reach, factory, context);
		if (machine === undefined) return failure("The machine in the settings can't be reached.", true);
		return { kind: "answered", answer: await ask(reach.engine(), await programsOn(machine, context), machine) };
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		return failure(wordsOf(error), mayHelp(error));
	}
}

/**
 * `factory`'s machine, reached in the name of the person it works for, who must still be allowed to use it; `undefined`:
 * none is chosen, or it can't be reached.
 */
export async function machineOf(
	{ host, keep }: Pick<Reach, "host" | "keep">,
	{ location, workspace, person }: At,
	context: Context,
): Promise<MachineHost | undefined> {
	if (location === null) return undefined;
	return machineFor(host(), keep(), { workspace, person, machine: location.machine }, context);
}

/** The settings the engine decides by. */
export function engineSettings(
	row: FactoryLine,
	{ picturesOnGitHub }: Pick<RepositoryLine, "picturesOnGitHub">,
): Settings {
	const { merge, label, tries, keepDays, privateWords } = row;
	return {
		merge,
		label,
		tries,
		keepDays,
		privateWords,
		picturesOnGitHub: picturesOnGitHub ?? null,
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
