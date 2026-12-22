// Starting programs on the factory's machine: the one way the engine reaches anything outside. Which ones it starts is
// listed in `engine/run.ts`: gh, git and gitleaks, docker and dropdb for what a session left running, and small ones for
// files and processes. A program is started itself, never through a shell, so nothing from GitHub can become a command;
// it finds what the person's own terminal finds, since the search path is the login shell's.

import { BACKGROUND_CONTEXT, type Context, reportError } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { NOT_STARTED, QUIET, type Ran, type RunProgram, SAID_TOO_MUCH, TOOK_TOO_LONG } from "./engine/run.ts";

/** The most a program may print on either stream, in characters. */
const OUTPUT_MAX = 32 * 1024 * 1024;

/** How long the login shell may take to say its search path. */
const SHELL_MS = 30_000;

/** On top of what the engine asks for: no pager and no colours. */
const ENVIRONMENT = { ...QUIET, GIT_PAGER: "cat", GH_PAGER: "cat", NO_COLOR: "1", CLICOLOR_FORCE: "0" };

/** Before and after the search path: a login shell may print words of its own around it. */
const MARK = "factory-path:";

/** The run function for `host`'s programs, for as long as `context` lasts and the host is reached. */
export async function programsOn(host: Pick<MachineHost, "env" | "platform">, context: Context): Promise<RunProgram> {
	const { env, platform } = host;
	if (platform !== "posix") throw new Error("The factory works on Linux and macOS only.");
	const environment = { ...ENVIRONMENT, ...(await loginPath(env, context)) };
	return async ({ program, args, stdin, timeoutMs }) => {
		if (stdin === undefined) return run(env, [program, ...args], timeoutMs, environment, context);
		const input = await inputFile(env, stdin, context);
		if (typeof input !== "string") return input;
		try {
			// A started program has no open input here, so it reads a file: the shell opens it and does nothing else.
			const command = ["/bin/sh", "-c", 'file=$1; shift; exec "$@" < "$file"', "sh", input, program, ...args];
			return await run(env, command, timeoutMs, environment, context);
		} finally {
			// Under a context of its own: a run that was called off leaves no private text behind either.
			const removed = await env.remove(input, { force: true }, BACKGROUND_CONTEXT);
			if (!removed.ok) reportError("souliane.factory: a temporary file stayed", removed.error, context);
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
): Promise<Ran> {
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

/** A file only this account may read, holding `text`; how it ended when this machine takes none. */
async function inputFile(env: Env, text: string, context: Context): Promise<string | Ran> {
	const refused = (why: string): Ran => ({ code: NOT_STARTED, stdout: "", stderr: `no temporary file: ${why}` });
	const file = await env.createTempFile({ prefix: "factory-", suffix: ".txt" }, context);
	if (!file.ok) return refused(file.error.message);
	const written = await env.writeFile(file.value, text, context);
	return written.ok ? file.value : refused(written.error.message);
}
