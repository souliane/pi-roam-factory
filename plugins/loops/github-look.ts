// Looking at GitHub for a loop's session: gh on the machine the session works on, in the name of its person, and of the
// answer only what `github-texts.ts` lets through.

import { type Ctx, invalid, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import type { MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { machineFor, type Started, startOn } from "../shared/programs.ts";
import { ASKS_FOR_A_PAUSE, type AskGitHub, oneOf, openOnes } from "./github-texts.ts";
import type { LookAtGitHub, OnGitHub } from "./result.ts";
import type { LoopLine, RunLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;
type Ended = Awaited<ReturnType<Awaited<ReturnType<typeof startOn>>>>;

const ENVIRONMENT = { GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", GH_PAGER: "cat", NO_COLOR: "1" };
const TIME_MS = 60_000;

/** The reach of a session's run into its machine. */
export type Desk = {
	readonly host: ServerRuntime["host"];
	readonly machines: MachineKeep;
	readonly run: RunLine;
	readonly loop: LoopLine;
};

export async function lookAtGitHub(desk: Desk, asked: LookAtGitHub, ctx: Own): Promise<OnGitHub> {
	const { host, machines, run } = desk;
	const machine = await machineFor(host, machines, run, ctx);
	if (machine === undefined) throw refused("The machine this session works on can't be reached.");
	const start = await startOn(machine, ENVIRONMENT, ctx);
	const program = (name: Started["program"], ...args: readonly string[]) =>
		start({ program: name, args, timeoutMs: TIME_MS });
	const repository = asked.repository ?? (await repositoryAt(desk, program, ctx));
	const ask: AskGitHub = async (path, how) => {
		const { code, stdout, stderr } = await program(
			"gh",
			"api",
			...(how === "list" ? ["--paginate", "--slurp"] : []),
			path,
		);
		if (code !== 0) throw refused(whyNot(code, stderr));
		const answer: unknown = JSON.parse(stdout);
		return how === "list" && Array.isArray(answer) ? answer.flat() : answer;
	};
	return asked.number === undefined
		? { repository, open: await openOnes(ask, repository, asked.skip), one: null }
		: { repository, open: null, one: await oneOf(ask, repository, asked.number, asked) };
}

/** GitHub's words on what went wrong name no text of anybody. Those on a pause have their point too far up to keep. */
function whyNot(code: number, stderr: string): string {
	if (/rate limit|HTTP 429/i.test(stderr)) return ASKS_FOR_A_PAUSE;
	return `GitHub said: ${stderr.trim().slice(-300) || `exit code ${code}`}`;
}

/** The repository in the folder the session works in. */
async function repositoryAt(
	{ run, loop }: Desk,
	program: (name: string, ...args: readonly string[]) => Promise<Ended>,
	ctx: Own,
): Promise<string> {
	const folder = loop.location?.folder ?? (await startFolder(run, ctx));
	const { stdout } =
		folder === undefined ? { stdout: "" } : await program("git", "-C", folder, "remote", "get-url", "origin");
	const found = repositoryIn(stdout.trim());
	if (found === undefined)
		throw refused("Name the repository as owner/name: the folder you work in is none from GitHub.");
	return found;
}

async function startFolder({ workspace }: RunLine, ctx: Own): Promise<string | undefined> {
	const { location } = await nearestDefaults(workspace, ctx);
	return location?.kind === "folder" ? location.location.folder : undefined;
}

/** `owner/name` of the address of a repository on GitHub. */
export function repositoryIn(address: string): string | undefined {
	return /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(address)?.[1];
}

function refused(words: string) {
	return invalid("args", words, { message: words });
}
