// The one place that starts gh and git. Every call has a time limit and says in plain words what went wrong.

import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { Answer } from "./answer.ts";
import { GITLEAKS } from "./privacy.ts";
import { NOT_STARTED, type Program, type Ran, type RunProgram, SAID_TOO_MUCH, TOOK_TOO_LONG } from "./run.ts";
import { ASKS_FOR_A_PAUSE, NOBODY_SIGNED_IN, says, Trouble } from "./trouble.ts";

const READ_SECONDS = 40;
const WRITE_SECONDS = 60;
const CLONE_SECONDS = 240;
const UPLOAD_SECONDS = 180;

const GH_NOT_SIGNED_IN = 4;
/** GitHub's words on this are long, with their point at the beginning: the end of them says nothing of it. */
const ASKED_TOO_MUCH = /rate limit|HTTP 429/i;

/** How git asks gh for the sign-in, where gh is on the search path. */
export const BARE_SIGN_IN = "!gh auth git-credential";

const SIGN_IN_WITH_GH = [
	"-c",
	"credential.https://github.com.helper=",
	"-c",
	`credential.https://github.com.helper=${BARE_SIGN_IN}`,
];

/**
 * What a repository brings along runs for its sessions, never for the engine. And a session may have told git to show
 * another object in the place of one (`git replace`).
 */
const NO_HOOKS = ["--no-replace-objects", "-c", "core.hooksPath=/dev/null"];

const WORTH_ANOTHER_TRY = new RegExp(
	[
		"HTTP 5\\d\\d|HTTP 429|rate limit|error connecting|i/o timeout|TLS handshake timeout|context deadline exceeded",
		"returned error: (5\\d\\d|429)|could not (resolve host|connect to server)|couldn't connect to server",
		"connection (reset|refused|timed out)|operation timed out|early EOF|RPC failed|remote end hung up",
		"cannot lock ref|index\\.lock|config\\.lock",
	].join("|"),
	"i",
);

export async function askRest(run: RunProgram, path: string): Promise<Answer> {
	return answerIn(await gh(run, ["api", path]));
}

/** Null: GitHub has it no longer, or never had it. It also hides what belongs to an account it suspended. */
export async function askIfThere(run: RunProgram, path: string): Promise<Answer | null> {
	try {
		return await askRest(run, path);
	} catch (error) {
		if (says(error, "HTTP 404", "HTTP 410")) return null;
		throw error;
	}
}

/** What isn't JSON, without colours. A newer gh refuses a text that has some, unless it is told; an older one doesn't know that word. */
export async function askText(run: RunProgram, path: string): Promise<string> {
	const ask = (...more: readonly string[]) => gh(run, ["api", ...more, path]);
	try {
		return stripVTControlCharacters(await ask("--allow-escape-sequences"));
	} catch (error) {
		if (!says(error, "unknown flag")) throw error;
		return stripVTControlCharacters(await ask());
	}
}

/** The entries of every page. */
export async function askRestPages(run: RunProgram, path: string): Promise<readonly Answer[]> {
	const pages = answerIn(await gh(run, ["api", "--paginate", "--slurp", path]));
	return pages.list.flatMap((page) => page.list);
}

type Variables = Readonly<Record<string, string | null>>;

export async function askGraphql(run: RunProgram, query: string, variables: Variables): Promise<Answer> {
	return answerIn(await gh(run, graphqlArgs(query, variables))).at("data");
}

/** For one question about several things: what GitHub answers stands where it refuses a part, which is `null` then. */
export async function askGraphqlParts(run: RunProgram, query: string, variables: Variables): Promise<Answer> {
	const program: Program = { program: "gh", args: graphqlArgs(query, variables), timeoutMs: READ_SECONDS * 1000 };
	const ran = await run(program);
	// With an error, too, gh prints what GitHub answered.
	if (ran.code !== 0 && !ran.stdout.startsWith('{"data":{')) throw explained(program, ran);
	return answerIn(ran.stdout).at("data");
}

function graphqlArgs(query: string, variables: Variables): readonly string[] {
	const given = Object.entries(variables).flatMap(([name, value]) =>
		value === null ? [] : ["-f", `${name}=${value}`],
	);
	return ["api", "graphql", "-f", `query=${query}`, ...given];
}

export async function sendRest(
	run: RunProgram,
	method: "POST" | "PUT" | "PATCH",
	path: string,
	body: Readonly<Record<string, unknown>>,
): Promise<Answer> {
	const args = ["api", "--method", method, path, "--input", "-"];
	return answerIn(await gh(run, args, { stdin: JSON.stringify(body), seconds: WRITE_SECONDS }));
}

/** Asks GitHub to do something about which it has nothing to say. */
export async function tellRest(run: RunProgram, path: string): Promise<void> {
	await gh(run, ["api", "--method", "POST", path], { seconds: WRITE_SECONDS });
}

/** Half a clone never stands at `folder`: it is made beside it and then moved. */
export async function clone(run: RunProgram, repository: string, folder: string): Promise<void> {
	const { dir, base } = posix.parse(folder);
	const beside = `${dir}/.${base}-${randomUUID().slice(0, 8)}`;
	await onDisk(run, "mkdir", "-p", "--", beside);
	try {
		await gh(run, ["repo", "clone", repository, `${beside}/${base}`], { seconds: CLONE_SECONDS });
		await onDisk(run, "mv", "--", `${beside}/${base}`, `${dir}/`);
	} finally {
		await removeFolder(run, beside);
	}
}

export async function git(run: RunProgram, folder: string, ...args: readonly string[]): Promise<string> {
	return finished(run, gitIn(folder, args));
}

/**
 * Whether nothing in `folder` would be lost with it but what git ignores: no change and no new file that isn't committed,
 * in a submodule either. A person's settings can have git keep quiet about those, so each is asked for by name.
 */
export async function isClean(run: RunProgram, folder: string): Promise<boolean> {
	const all = ["--untracked-files=normal", "--ignore-submodules=none"];
	return (await git(run, folder, "status", "--porcelain", ...all)).trim() === "";
}

function gitIn(folder: string, args: readonly string[]): Program {
	return {
		program: "git",
		args: ["-C", folder, ...NO_HOOKS, ...SIGN_IN_WITH_GH, ...args],
		timeoutMs: WRITE_SECONDS * 1000,
	};
}

/** How git asks gh for the sign-in, whatever search path git is started with: a session's shell may know no gh. */
export async function signInWithGh(run: RunProgram): Promise<string> {
	const { code, stdout } = await run({
		program: "sh",
		args: ["-c", "command -v gh"],
		timeoutMs: READ_SECONDS * 1000,
	});
	const path = stdout.trimEnd();
	if (code !== 0 || !path.startsWith("/")) return BARE_SIGN_IN;
	return `!'${path.replaceAll("'", "'\\''")}' auth git-credential`;
}

/** Where `path` really lies, after every link. It has to be there. */
export async function realPath(run: RunProgram, path: string): Promise<string> {
	const program: Program = { program: "realpath", args: ["--", path], timeoutMs: READ_SECONDS * 1000 };
	return (await finished(run, program)).trimEnd();
}

export function exists(run: RunProgram, path: string): Promise<boolean> {
	return test(run, "-e", path);
}

/** What the file at `path` holds, through links; nothing where no file is there. */
export async function readFileThere(run: RunProgram, path: string): Promise<string> {
	const args = ["-c", '[ ! -f "$1" ] || cat -- "$1"', "sh", path];
	return finished(run, { program: "sh", args, timeoutMs: READ_SECONDS * 1000 });
}

/** Whether there is a file at `path` with anything in it. */
export function holdsSomething(run: RunProgram, path: string): Promise<boolean> {
	return test(run, "-s", path);
}

async function test(run: RunProgram, question: "-e" | "-s", path: string): Promise<boolean> {
	const program: Program = { program: "test", args: [question, path], timeoutMs: READ_SECONDS * 1000 };
	const ran = await run(program);
	if (ran.code > 1) throw explained(program, ran);
	return ran.code === 0;
}

/** gh uploads `files`. Where the text names one, relative to where `textFile` lies, it puts its address on GitHub. */
export async function commentWithFiles(
	run: RunProgram,
	repository: string,
	number: number,
	textFile: string,
	files: readonly string[],
): Promise<void> {
	const attached = files.flatMap((file) => ["--attach", file]);
	const args = ["pr", "comment", String(number), "--repo", repository, "--body-file", textFile, ...attached];
	await gh(run, args, { seconds: UPLOAD_SECONDS });
}

export async function canUploadFiles(run: RunProgram): Promise<boolean> {
	return (await gh(run, ["pr", "comment", "--help"])).includes("--attach");
}

/** Only its owner can read it and run it, and nobody can change it. */
export async function writeProgram(run: RunProgram, path: string, text: string): Promise<void> {
	const args = ["-m", "500", "/dev/stdin", path];
	await finished(run, { program: "install", args, stdin: text, timeoutMs: WRITE_SECONDS * 1000 });
}

/** Only its owner can read it. */
export async function writeText(run: RunProgram, path: string, text: string): Promise<void> {
	const args = ["-m", "600", "/dev/stdin", path];
	await finished(run, { program: "install", args, stdin: text, timeoutMs: WRITE_SECONDS * 1000 });
}

/** `to` must not be there. */
export async function moveFolder(run: RunProgram, from: string, to: string): Promise<void> {
	await onDisk(run, "mv", "--", from, to);
}

export async function makeFolder(run: RunProgram, path: string): Promise<void> {
	await onDisk(run, "mkdir", "-p", "--", path);
}

/** The oldest git the factory works with: the first that knows `rev-parse --path-format`. */
const GIT_NEEDED = "2.31";

/** What is wrong with a git that is too old, in a sentence; `null`: it isn't, or it tells no version. */
export async function whyGitIsTooOld(run: RunProgram): Promise<string | null> {
	const said = await finished(run, { program: "git", args: ["--version"], timeoutMs: READ_SECONDS * 1000 });
	const [version, major, minor] = /(\d+)\.(\d+)(?:\.\d+)*/.exec(said) ?? [];
	const [neededMajor = 0, neededMinor = 0] = GIT_NEEDED.split(".").map(Number);
	if (version === undefined || Number(major) > neededMajor) return null;
	if (Number(major) === neededMajor && Number(minor) >= neededMinor) return null;
	return `git ${version} on this machine is too old: the factory needs ${GIT_NEEDED} or newer, and starts nothing before that.`;
}

/** Asked before anything else at each look: all paths come from git. */
export async function gitMustBeNewEnough(run: RunProgram): Promise<void> {
	const why = await whyGitIsTooOld(run);
	if (why !== null) throw new Trouble(why);
}

/** Whether gitleaks is there, in a version that reads what it is given. */
export async function knowsGitleaks(run: RunProgram): Promise<boolean> {
	return (
		(await run({ program: "gitleaks", args: GITLEAKS, stdin: "nothing", timeoutMs: READ_SECONDS * 1000 })).code === 0
	);
}

/** `folder` and all in it can be written to or not; what a link in it leads to is left as it is. */
export async function setMode(run: RunProgram, mode: "a-w" | "u+w", folder: string): Promise<void> {
	// `--` before the mode: macOS's chmod takes all after it for files.
	const args = ["-R", "--", mode, folder];
	await finished(run, { program: "chmod", args, timeoutMs: WRITE_SECONDS * 1000 });
}

/** A folder or a file. What can't be removed stays: a leftover stops nothing. */
export async function removeFolder(run: RunProgram, path: string): Promise<void> {
	await run({ program: "rm", args: ["-rf", "--", path], timeoutMs: WRITE_SECONDS * 1000 });
}

async function onDisk(run: RunProgram, program: "mkdir" | "mv", ...args: readonly string[]): Promise<void> {
	await finished(run, { program, args, timeoutMs: WRITE_SECONDS * 1000 });
}

async function gh(
	run: RunProgram,
	args: readonly string[],
	{ stdin, seconds = READ_SECONDS }: { readonly stdin?: string; readonly seconds?: number } = {},
): Promise<string> {
	const input = stdin === undefined ? {} : { stdin };
	return finished(run, { program: "gh", args, ...input, timeoutMs: seconds * 1000 });
}

async function finished(run: RunProgram, program: Program): Promise<string> {
	const ran = await run(program);
	if (ran.code === 0) return ran.stdout;
	throw explained(program, ran);
}

function explained({ program, timeoutMs }: Program, { code, stderr }: Ran): Trouble {
	if (code === TOOK_TOO_LONG)
		return new Trouble(`${program} did not answer within ${timeoutMs / 1000} seconds.`, { retry: true });
	if (code === SAID_TOO_MUCH) return new Trouble(`${program} said more than can be read.`);
	if (code === NOT_STARTED) return notStarted(program, stderr);
	if (program === "gh" && (code === GH_NOT_SIGNED_IN || stderr.includes("HTTP 401")))
		return new Trouble(NOBODY_SIGNED_IN);
	if (program === "gh" && ASKED_TOO_MUCH.test(stderr)) return new Trouble(ASKS_FOR_A_PAUSE, { retry: true });

	const said = stderr.trim().replace(/\s+/g, " ").slice(-300) || `exit code ${code}`;
	return new Trouble(`${program === "gh" ? "GitHub" : program} said: ${said}`, {
		retry: WORTH_ANOTHER_TRY.test(stderr),
	});
}

function notStarted(program: string, reason: string): Trouble {
	if (reason === "" || /ENOENT|not found|no such file/i.test(reason))
		return new Trouble(`The program “${program}” is not installed on this machine.`);
	return new Trouble(`${program} could not be started: ${reason}`, { retry: true });
}

function answerIn(text: string): Answer {
	try {
		return new Answer(JSON.parse(text));
	} catch (error) {
		throw new Trouble("GitHub's answer is not JSON.", { retry: true, cause: error });
	}
}
