// Names of its own for each session's folder, so that two agents side by side hardly ever share a server, a container or
// a database, and the end of what still runs under them when the folder goes.

import { createHash } from "node:crypto";
import type { Program, RunProgram } from "./run.ts";
import { NOT_STARTED } from "./run.ts";
import { Trouble } from "./trouble.ts";

const PREFIX = "factory-";
const FIRST_PORT = 20_000;
const PORTS_EACH = 20;
/** All of them stay below 32,768, where Linux takes its ports for outgoing connections from. */
const RANGES = 638;
const SECONDS = 40;

/** What a session's programs find in their environment. */
export type OwnNames = Readonly<
	Record<
		"FACTORY_NAME" | "FACTORY_PORT" | "FACTORY_DATABASE" | "COMPOSE_PROJECT_NAME" | "NODE_DISABLE_COMPILE_CACHE",
		string
	>
>;

/** Always the same for the same folder. The session may use the 20 ports from `FACTORY_PORT` on. */
export function ownNames(folder: string): OwnNames {
	const own = createHash("sha256").update(folder).digest("hex").slice(0, 8);
	const name = `${PREFIX}${own}`;
	return {
		FACTORY_NAME: name,
		FACTORY_PORT: String(FIRST_PORT + (Number.parseInt(own, 16) % RANGES) * PORTS_EACH),
		FACTORY_DATABASE: name.replaceAll("-", "_"),
		// Docker Compose puts it on all it makes.
		COMPOSE_PROJECT_NAME: name,
		// Pi's own cache for Node would else keep pieces of the repository's files when all else is gone.
		NODE_DISABLE_COMPILE_CACHE: "1",
	};
}

/** Ends the programs and removes the containers and databases that carry the names of `folder`, and nothing else. */
export async function endWhatRuns(run: RunProgram, folder: string): Promise<void> {
	const { FACTORY_NAME: name, FACTORY_DATABASE: database } = ownNames(folder);
	await endPrograms(run, name);
	await removeContainers(run, name);
	// Django and others put "test_" before the name for a run of the tests.
	for (const each of [database, `test_${database}`]) await removeDatabase(run, each);
}

/** A program is a session's when the name is in its environment. Where it stands says nothing: a person may, too. */
async function endPrograms(run: RunProgram, name: string): Promise<void> {
	for (const signal of ["-TERM", "-KILL"]) {
		const programs = await programsWith(run, name);
		if (programs.length === 0) return;
		await call(run, "kill", [signal, ...programs]);
		await call(run, "sleep", ["2"]);
	}
	if ((await programsWith(run, name)).length > 0)
		throw new Trouble(`Programs of its session still run (${name} in their environment) and can't be ended.`);
}

/** Their numbers. A machine without /proc, such as a Mac, tells no environment of a program: there nothing is ended. */
async function programsWith(run: RunProgram, name: string): Promise<readonly string[]> {
	const looking = ["-exec", "grep", "-lzxF", "-e", `FACTORY_NAME=${name}`, "{}", "+"];
	const { stdout } = await call(run, "find", [
		"/proc",
		"-mindepth",
		"2",
		"-maxdepth",
		"2",
		"-name",
		"environ",
		...looking,
	]);
	return stdout.split("\n").flatMap((line) => /^\/proc\/(\d+)\/environ$/.exec(line)?.[1] ?? []);
}

async function removeContainers(run: RunProgram, name: string): Promise<void> {
	const ofProject = ["--filter", `label=com.docker.compose.project=${name}`];
	const containers = new Set([
		...(await listed(run, ["ps", "-aq", ...ofProject])),
		...(await listed(run, ["ps", "-aq", "--filter", `name=^/?${name}$`])),
	]);
	if (containers.size > 0) await docker(run, ["rm", "-f", "-v", ...containers]);
	for (const kind of ["network", "volume"]) {
		const all = await listed(run, [kind, "ls", "-q", ...ofProject]);
		if (all.length > 0) await docker(run, [kind, "rm", ...all]);
	}
}

/** Nothing where docker isn't there, doesn't run, or isn't open to this person: then no session made anything with it. */
async function listed(run: RunProgram, args: readonly string[]): Promise<readonly string[]> {
	const { code, stdout, stderr } = await call(run, "docker", args);
	if (code === NOT_STARTED || /connect|permission denied/i.test(stderr)) return [];
	if (code !== 0) throw dockerSaid(stderr);
	return stdout.split("\n").filter((line) => line !== "");
}

async function docker(run: RunProgram, args: readonly string[]): Promise<void> {
	const { code, stderr } = await call(run, "docker", args);
	if (code !== 0) throw dockerSaid(stderr);
}

function dockerSaid(stderr: string): Trouble {
	return new Trouble(`docker said: ${stderr.trim().slice(-300) || "nothing, and gave no answer in time"}`);
}

/** Only where a PostgreSQL server on this machine lets the person in without a password. */
async function removeDatabase(run: RunProgram, database: string): Promise<void> {
	const { code, stderr } = await call(run, "dropdb", ["--if-exists", "--force", "--no-password", database]);
	const isNoServer = code === NOT_STARTED || /connection|connect to|role .* does not exist|password/i.test(stderr);
	if (code !== 0 && !isNoServer) throw new Trouble(`dropdb said: ${stderr.trim().slice(-300)}`);
}

function call(run: RunProgram, program: Program["program"], args: readonly string[]): ReturnType<RunProgram> {
	return run({ program, args, timeoutMs: SECONDS * 1000 });
}
