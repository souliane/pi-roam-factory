// Getting a session's folder ready, and tidying up after it: the repository's own `.factory/setup` and `.factory/teardown`,
// where it brings them. They run in the folder, with its names in their environment (`own-names.ts`), so that two folders
// side by side never share a server or a database. Only for work of our own: nobody runs a stranger's.
//
// What they say and set is kept in the folder's git directory, where it is no part of the repository.

import { stripVTControlCharacters } from "node:util";
import { exists, git, isClean } from "./gh.ts";
import { unguarded } from "./guard.ts";
import { endWhatRuns, ownNames } from "./own-names.ts";
import { type RunProgram, TOOK_TOO_LONG } from "./run.ts";
import { Trouble } from "./trouble.ts";

const MINUTE = 60_000;
const SETUP_MS = 20 * MINUTE;
const TEARDOWN_MS = 2 * MINUTE;
const SECOND = 1000;

/** The most that is read of what the setup sets, and that is told of what it printed. */
const SET_MAX = 65_536;
const TOLD_MAX = 1500;
const CAUSE_MAX = 300;

/** In the folder's own git settings: which setup ran there last, or `begun` while it isn't known how that ended. */
const RAN = "factory.setup";

/**
 * The folder first, then the file for the output, then the names; nothing of it is read as a command. It gets a clean
 * environment: what the server that started it has in its own, keys perhaps, is no business of a repository's.
 */
const PROGRAM = [
	'cd "$1" || exit 126; log=$2; program=$3; shift 3',
	"me=$(id -un)",
	// biome-ignore lint/suspicious/noTemplateCurlyInString: the shell's own, with what holds where the machine sets none.
	'set -- HOME="$HOME" USER="$me" LOGNAME="$me" SHELL="${SHELL:-/bin/sh}" PATH="$PATH" LANG="${LANG:-C.UTF-8}" TMPDIR="${TMPDIR:-/tmp}" "$@"',
	// Where a user's own docker or podman is, as the session's shell finds it, too.
	'[ -z "$XDG_RUNTIME_DIR" ] || set -- XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" "$@"',
	'[ -z "$DOCKER_HOST" ] || set -- DOCKER_HOST="$DOCKER_HOST" "$@"',
	'exec env -i "$@" "./$program" > "$log" 2>&1 < /dev/null',
].join("\n");

export type SetUp =
	/** The repository brings no setup: the agent reads how it is done. */
	| { readonly kind: "none" }
	/** `set`: what it wants in the session's environment. `log`: where its output is. */
	| { readonly kind: "ready"; readonly set: Readonly<Record<string, string>>; readonly log: string }
	/** `isOwn`: this branch changed `.factory/`, so it may be to blame, and its session can repair it. */
	| {
			readonly kind: "failed";
			readonly why: string;
			/** The line of it that says most: the last one it printed. */
			readonly cause: string;
			readonly log: string;
			readonly isOwn: boolean;
			/** The newest commit of the default branch known here; `""`: none. */
			readonly base: string;
	  };

/**
 * Runs the setup of `folder`, before each session: since the last one its server may have ended, or its packages may have
 * changed. One that can't run twice is undone and run from the beginning. The git hooks it installs become the clone's.
 */
export async function setUp(run: RunProgram, folder: string): Promise<SetUp> {
	if (!(await exists(run, `${folder}/.factory/setup`))) return { kind: "none" };
	await catchUp(run, folder);
	return unguarded(run, folder, () => runSetUp(run, folder));
}

async function runSetUp(run: RunProgram, folder: string): Promise<SetUp> {
	// The newest commit may bring none any more.
	if (!(await exists(run, `${folder}/.factory/setup`))) return { kind: "none" };
	const wasClean = await isClean(run, folder);
	const files = await filesOf(run, folder);
	const now = (await git(run, folder, "hash-object", ".factory/setup")).trim();
	const before = await settingOf(run, folder);
	// Another setup's, or one that never came to its end.
	if (before !== "" && before !== now) await tearDown(run, folder);

	let failure = await setUpOnce(run, folder, files, now);
	if (failure !== null && before === now) {
		await tearDown(run, folder);
		failure = await setUpOnce(run, folder, files, now);
	}
	if (failure === null) return { kind: "ready", set: await whatItSet(run, files), log: files.log };
	const isOwn = await changesItsSetup(run, folder);
	await tearDown(run, folder);
	if (wasClean) await throwChangesAway(run, folder);
	return { kind: "failed", ...failure, log: files.log, isOwn, base: await commitOf(run, folder, DEFAULT_BRANCH) };
}

const DEFAULT_BRANCH = "refs/remotes/origin/HEAD";

/**
 * Brings a branch on which nobody worked yet to the default branch as it is now: while the folder waited, what its setup
 * needs may have been repaired there. One that is on GitHub stays: it may be a release's, cut from the default branch and
 * without a commit of its own.
 */
async function catchUp(run: RunProgram, folder: string): Promise<void> {
	try {
		const branch = (await git(run, folder, "symbolic-ref", "--quiet", "HEAD")).trim();
		if ((await git(run, folder, "ls-remote", "origin", branch)).trim() !== "") return;
		await git(run, folder, "fetch", "--quiet", "origin");
		// What isn't committed stays where it is, whatever a person set.
		await git(run, folder, "-c", "merge.autoStash=false", "merge", "--ff-only", "--quiet", DEFAULT_BRANCH);
	} catch (error) {
		// A review's folder, a branch with work of its own, or GitHub is away: it stays as it is.
		if (!(error instanceof Trouble)) throw error;
	}
}

/** Takes away what a failed setup changed: it would stand in the way of a newer commit. Only where nothing else was. */
async function throwChangesAway(run: RunProgram, folder: string): Promise<void> {
	await git(run, folder, "reset", "--hard", "--quiet");
	await git(run, folder, "clean", "--force", "-d", "--quiet");
}

async function commitOf(run: RunProgram, folder: string, name: string): Promise<string> {
	try {
		return (await git(run, folder, "rev-parse", "--verify", "--quiet", `${name}^{commit}`)).trim();
	} catch (error) {
		if (error instanceof Trouble) return "";
		throw error;
	}
}

type Failure = { readonly why: string; readonly cause: string };

async function setUpOnce(run: RunProgram, folder: string, files: Files, id: string): Promise<Failure | null> {
	await git(run, folder, "config", "--worktree", RAN, "begun");
	const failure = await start(run, folder, "setup", files, SETUP_MS);
	if (failure === null) await git(run, folder, "config", "--worktree", RAN, id);
	return failure;
}

/** Undoes the setup of `folder`, if one ever began there, and ends what still runs. Answers what went wrong; `null`: nothing. */
export async function tearDown(run: RunProgram, folder: string): Promise<string | null> {
	const began = (await settingOf(run, folder)) !== "";
	let failure: Failure | null = null;
	if (began && (await exists(run, `${folder}/.factory/teardown`))) {
		const { set, log } = await filesOf(run, folder);
		failure = await start(
			run,
			folder,
			"teardown",
			{ set, log: log.replace(/setup\.log$/, "teardown.log") },
			TEARDOWN_MS,
		);
	}
	await endWhatRuns(run, folder);
	if (began) await git(run, folder, "config", "--worktree", "--unset-all", RAN);
	return failure?.why ?? null;
}

type Files = { readonly log: string; readonly set: string };

async function filesOf(run: RunProgram, folder: string): Promise<Files> {
	const own = (await git(run, folder, "rev-parse", "--path-format=absolute", "--git-dir")).trim();
	return { log: `${own}/factory-setup.log`, set: `${own}/factory-setup.env` };
}

/** Runs one of the two; answers why it failed, `null`: it went well. */
async function start(
	run: RunProgram,
	folder: string,
	name: "setup" | "teardown",
	{ log, set }: Files,
	timeoutMs: number,
): Promise<Failure | null> {
	const program = `.factory/${name}`;
	const known = name === "setup" ? {} : await whatItSet(run, { log, set });
	if (name === "setup") await run({ program: "rm", args: ["-f", "--", set], timeoutMs: 40 * SECOND });
	const names = Object.entries({ ...known, ...ownNames(folder), FACTORY_ENV: set }).map(
		([key, value]) => `${key}=${value}`,
	);
	const args = ["-c", PROGRAM, "sh", folder, log, program, ...names];
	const { code } = await run({ program: "sh", args, timeoutMs });
	if (code === 0) return null;
	const ended = howItEnded(program, code, timeoutMs);
	const words = await lastWords(run, log);
	const isItsOwnEnd = code !== TOOK_TOO_LONG && code !== 126;
	return {
		why: [ended, words].filter((each) => each !== "").join("\n\n"),
		cause: (isItsOwnEnd && lastLine(words)) || ended,
	};
}

/** The last line somebody can read, without colours. */
function lastLine(words: string): string {
	const lines = stripVTControlCharacters(words).split("\n");
	return (lines.findLast((line) => /[\p{L}\p{N}]/u.test(line)) ?? "").trim().slice(0, CAUSE_MAX);
}

function howItEnded(program: string, code: number, timeoutMs: number): string {
	if (code === TOOK_TOO_LONG) return `${program} took longer than ${timeoutMs / MINUTE} minutes.`;
	if (code === 126) return `${program} can't be started. Make it executable: git update-index --chmod=+x ${program}`;
	return `${program} ended with code ${code}.`;
}

async function lastWords(run: RunProgram, log: string): Promise<string> {
	const args = ["-c", String(TOLD_MAX), "--", log];
	const { code, stdout } = await run({ program: "tail", args, timeoutMs: 40 * SECOND });
	return code === 0 ? stdout.toWellFormed().trim() : "";
}

/** The lines `NAME=value` the setup wrote. Its folder's own names stay as they are: by them it is tidied up. */
async function whatItSet(run: RunProgram, { set }: Files): Promise<Readonly<Record<string, string>>> {
	if (!(await exists(run, set))) return {};
	const { stdout } = await run({ program: "head", args: ["-c", String(SET_MAX), "--", set], timeoutMs: 40 * SECOND });
	const lines = stdout.split("\n").flatMap((line) => {
		const [, name, value] = /^(?:export )?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line) ?? [];
		return name === undefined || value === undefined || OURS.has(name) ? [] : [[name, value] as const];
	});
	return Object.fromEntries(lines);
}

const OURS: ReadonlySet<string> = new Set([...Object.keys(ownNames("")), "FACTORY_ENV"]);

async function settingOf(run: RunProgram, folder: string): Promise<string> {
	try {
		return (await git(run, folder, "config", "--default", "", "--get", RAN)).trim();
	} catch (error) {
		// What is left of a folder that was removed only in part.
		if (error instanceof Trouble && !error.retry) return "";
		throw error;
	}
}

/** Whether `.factory/` here is another one than on the default branch. */
async function changesItsSetup(run: RunProgram, folder: string): Promise<boolean> {
	try {
		const changed = await git(run, folder, "diff", "--name-only", DEFAULT_BRANCH, "--", ".factory");
		return changed.trim() !== "";
	} catch (error) {
		// Not known here: why the setup failed is what a person has to read, not this.
		if (error instanceof Trouble) return false;
		throw error;
	}
}
