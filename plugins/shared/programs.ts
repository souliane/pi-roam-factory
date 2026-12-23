// Starting programs on a machine of Pi, for an account that works there. A program is started itself, never through a
// shell, so no text from outside can become a command; it finds what the account's own terminal finds, since the search
// path is the login shell's.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type PersonId,
	type Reference,
	reportError,
	sleep,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	type MachineHost,
	type MachineKeep,
	machineAnswer,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { isClosed, letDown } from "./fence/close.ts";

/** One program to start. */
export type Started = {
	readonly program: string;
	readonly args: readonly string[];
	readonly stdin?: string;
	readonly timeoutMs: number;
};

/** How it ended. `code` is the program's own, or one of the three below, as shells say it. */
export type Ended = { readonly code: number; readonly stdout: string; readonly stderr: string };

export const TOOK_TOO_LONG = 124;
export const SAID_TOO_MUCH = 125;
/** It isn't there, or its machine isn't: the reason is in `stderr`. */
export const NOT_STARTED = 127;

/** The most a program may print on either stream, in characters. */
const OUTPUT_MAX = 32 * 1024 * 1024;

/** How long the login shell may take to say its search path. */
const SHELL_MS = 30_000;

/** Before and after the search path: a login shell may print words of its own around it. */
const MARK = "search-path:";

/** Where work is done, and in whose name the machine is reached. */
export type Reach = {
	readonly workspace: WorkspaceId;
	readonly person: PersonId;
	readonly machine: MachineId;
};

/**
 * The machine `at` names, whose person must still be allowed to use it; `undefined`: it can't be reached. In a closed place
 * it changes something: a machine that doesn't show there yet is let down into it.
 */
export function machineFor(
	host: ServerRuntime["host"],
	keep: MachineKeep,
	{ workspace, person, machine }: Reach,
	context: Context,
): Promise<MachineHost | undefined> {
	return host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		await untilThere(things, workspace, ctx);
		const caller = { kind: "person", person } as const;
		let answer = await machineAnswer(things, workspace, machine, caller, ctx);
		if (answer === undefined && (await isClosed(workspace, ctx))) {
			// A closed place shows its machine only once somebody let it down: here, for work that begins with its place.
			await letDown(workspace, [machine], ctx);
			answer = await machineAnswer(things, workspace, machine, caller, ctx);
		}
		checkMachine(machine, caller, answer);
		return reachMachine(things, keep, workspace, machine, ctx);
	}, context);
}

/**
 * Waits until `workspace` is there: work that begins together with its place may be a moment early. After ten seconds it
 * gives up without a word, and what is asked next says what is missing.
 */
async function untilThere(things: Reference<typeof Things>, workspace: WorkspaceId, context: Context): Promise<void> {
	for (let looks = 0; looks < 50; looks += 1) {
		if ((await things.archivedOf({ workspaces: [workspace] }, context)).length > 0) return;
		await sleep(200, context);
	}
}

/** A function that starts programs on `machine`, for as long as `context` lasts, each with `more` on top of its environment. */
export async function startOn(
	{ env, platform }: Pick<MachineHost, "env" | "platform">,
	more: Readonly<Record<string, string>>,
	context: Context,
): Promise<(program: Started) => Promise<Ended>> {
	if (platform !== "posix") throw new Error("This works on Linux and macOS only.");
	const environment = { ...more, ...(await loginPath(env, context)) };
	return async ({ program, args, stdin, timeoutMs }) => {
		if (stdin === undefined) return run(env, [program, ...args], timeoutMs, environment, context);
		const made = await env.createTempDir("input-", context);
		if (!made.ok) return noInput(made.error.message);
		try {
			const input = `${made.value}/input`;
			const written = await env.writeFile(input, stdin, context);
			if (!written.ok) return noInput(written.error.message);
			// A started program has no open input here, so it reads a file: the shell opens it and does nothing else.
			const command = ["/bin/sh", "-c", 'file=$1; shift; exec "$@" < "$file"', "sh", input, program, ...args];
			return await run(env, command, timeoutMs, environment, context);
		} finally {
			// Under a context of its own: a run that was called off leaves no private text behind either.
			const removed = await env.remove(made.value, { recursive: true, force: true }, BACKGROUND_CONTEXT);
			if (!removed.ok) reportError("souliane: a temporary folder stayed", removed.error, context);
		}
	};
}

type Env = MachineHost["env"];

async function run(
	env: Env,
	command: readonly string[],
	timeoutMs: number,
	environment: Record<string, string>,
	context: Context,
): Promise<Ended> {
	const said = { stdout: "", stderr: "" };
	const ran = await env.exec(
		command,
		{
			// In seconds, unlike everything else here.
			timeout: timeoutMs / 1000,
			env: environment,
			onOutput: (text, _context, { stream }) => {
				if (said[stream].length <= OUTPUT_MAX) said[stream] += text;
			},
		},
		context,
	);
	if (!ran.ok) {
		context.abortSignal?.throwIfAborted();
		if (ran.error.code === "timeout")
			return { code: TOOK_TOO_LONG, stdout: "", stderr: `it took longer than ${timeoutMs / 1000} seconds` };
		return { code: NOT_STARTED, stdout: "", stderr: ran.error.message };
	}
	if (said.stdout.length > OUTPUT_MAX)
		return { code: SAID_TOO_MUCH, stdout: "", stderr: "it printed more than can be read" };
	return { code: ran.value.exitCode, ...said };
}

/** The login shell's search path; nothing when it says none, so the machine's own stays. */
async function loginPath(env: Env, context: Context): Promise<{ PATH?: string }> {
	const command = [
		"/bin/sh",
		"-c",
		'exec "$' + '{SHELL:-/bin/sh}" -lc "$1"',
		"sh",
		`printf '\\n${MARK}%s\\n' "$PATH"`,
	];
	const { stdout } = await run(env, command, SHELL_MS, {}, context);
	const line = stdout.split("\n").findLast((each) => each.startsWith(MARK));
	const path = line?.slice(MARK.length).trim() ?? "";
	return path === "" ? {} : { PATH: path };
}

/** How a program ended that could not be given its input. */
function noInput(why: string): Ended {
	return { code: NOT_STARTED, stdout: "", stderr: `no temporary file: ${why}` };
}
