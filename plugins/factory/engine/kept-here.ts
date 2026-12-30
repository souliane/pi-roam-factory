// The folders of a public repository's sessions. What gets onto GitHub is public at once and for good, so no session there
// publishes anything: it commits, and the factory sends what was read. Its git knows no way to push, and neither git nor gh
// is signed in. And nothing of the machine's own reaches it through a folder above its own.
//
// That holds against mistakes. It is no lock: a session runs as the user who is signed in, and one that means to finds a way.

import { posix } from "node:path";
import { git } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

/** Its name is what git says when somebody pushes. */
const NOWHERE = "url.file:///the-factory-sends-this-once-it-was-read/.pushInsteadOf";
/** Whole kinds of addresses, since GitHub answers to many. Without a user name before it, one over ssh has "git@". */
const ADDRESSES = ["https://", "http://", "ssh://", "git://", "git@"];
const HELPER = "credential.https://github.com.helper";
const MARK = "factory.keptHere";

/**
 * For the environment of what such a session starts; an empty token is none. Git reads its settings here last, above the
 * person's and those of every clone, so they hold in any other folder the session goes to. The folder's own settings below
 * hold where the environment is lost.
 */
const SIGNED_OUT = {
	GH_TOKEN: "",
	GITHUB_TOKEN: "",
	GIT_SSH_COMMAND: "false",
	GIT_CONFIG_COUNT: "2",
	GIT_CONFIG_KEY_0: "credential.helper",
	GIT_CONFIG_VALUE_0: "",
	GIT_CONFIG_KEY_1: NOWHERE,
	GIT_CONFIG_VALUE_1: "https://",
} as const;

export type SignedOut = Readonly<Record<keyof typeof SIGNED_OUT | "GH_CONFIG_DIR", string>>;

/** gh looks for a sign-in in a folder that nobody makes. */
export function signedOut(folder: string): SignedOut {
	return { ...SIGNED_OUT, GH_CONFIG_DIR: `${folder}.no-sign-in` };
}

/** Sets git's settings of `folder` alone, or takes them back once the repository is private. */
export async function setKeptHere(run: RunProgram, folder: string, isKept: boolean): Promise<void> {
	const was = await isKeptHere(run, folder);
	if (!(isKept || was)) return;
	const set = (...args: readonly string[]) => git(run, folder, "config", "--worktree", ...args);
	if (was) for (const name of [NOWHERE, HELPER, MARK]) await set("--unset-all", name);
	if (!isKept) return;
	// The mark first: a stop in between is then put right by the next start.
	await set("--replace-all", MARK, "true");
	await set("--replace-all", HELPER, "");
	for (const address of ADDRESSES) await set("--add", NOWHERE, address);
}

export async function isKeptHere(run: RunProgram, folder: string): Promise<boolean> {
	return (await git(run, folder, "config", "--default", "", "--get", MARK)).trim() === "true";
}

/** Pi reads these in the folder a session works in and in each one above it. */
const RULES = ["AGENTS.override.md", "AGENTS.md", "AGENTS.MD", "CLAUDE.md", "CLAUDE.MD", ".agents/skills"];

/**
 * Names those of its arguments after the first that are there. The skills of the home folder are a person's own: no
 * session of ours gets them. `$1`: the skills above a session's folder, where a review starts: they may hold the links to
 * the sets of skills (`skill-set.ts`), and nothing else. What a name with a dot hides, Pi doesn't read.
 */
const THERE = `ours=$1
shift
only_links() {
	for one in "$1"/* "$1/~factory-sets"/*; do
		if [ "$one" = "$1/~factory-sets" ]; then
			[ ! -L "$one" ]
		else
			case $(readlink -- "$one") in
				*/.factory-skills/*) [ "\${one%/*}" != "$1" ] ;;
				*) [ ! -e "$one" ] && [ ! -L "$one" ] ;;
			esac
		fi || return 1
	done
}
for each; do
	[ -e "$each" ] && [ "$each" != "$HOME/.agents/skills" ] || continue
	[ "$each" = "$ours" ] && only_links "$each" && continue
	printf "%s\\n" "$each"
done; true`;

/** Throws when an agent in `folder` would get rules or skills that lie above it: they are the machine's. */
export async function mustBeAlone(run: RunProgram, folder: string): Promise<void> {
	const above: string[] = [];
	for (let at = posix.dirname(folder); at !== above.at(-1); at = posix.dirname(at)) above.push(at);
	// A review starts in the folder above its own.
	const paths = [
		posix.join(posix.dirname(folder), ".pi/skills"),
		...above.flatMap((at) => RULES.map((name) => posix.join(at, name))),
	];
	const ours = posix.join(posix.dirname(folder), ".agents/skills");
	const args = ["-c", THERE, "sh", ours, ...paths];
	const { code, stdout } = await run({ program: "sh", args, timeoutMs: 40_000 });
	if (code !== 0) throw new Trouble(`The folders above ${folder} can't be looked through.`, { retry: true });
	const [first = ""] = stdout.split("\n");
	if (first === "") return;
	throw new Trouble(
		`${first} would reach the agent, and what it makes here gets public. Move that out of the folders above ${folder}.`,
	);
}
