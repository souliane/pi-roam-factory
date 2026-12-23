// What a commit or a pull request must say: `node scripts/quality/commit.ts message <file>` for the hook, `since <commit>
// [<until>]` for CI and the gate. The subject is a Conventional Commit. And whatever makes a check weaker, found by the
// same code the factory uses on others, gives its reason: in place, or in a line `Weakens: <file>: <why>` of the message.

import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { type ChangedFile, whatIsWeakened } from "../../plugins/factory/engine/weakened.ts";
import { type Known, longer } from "./known.ts";
import { besidesNewScripts } from "./new-scripts.ts";
import { noPast, sharedPast } from "./past.ts";
import { ROOT } from "./repository.ts";

const SUBJECT = /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w-]+\))?!?: \S.{0,99}$/;
const BY_GIT = /^(Merge|Revert) /;

/** A suppression with its reason beside it, as Biome and TypeScript take one. */
const REASON_IN_PLACE = /biome-ignore [\w/-]+(\([^)]*\))?: \S.{9,}|@ts-expect-error:? \S.{9,}/;

const DIFF = ["diff", "--no-color", "--no-ext-diff", "--find-renames", "--src-prefix=a/", "--dst-prefix=b/"];

export function subjectFault(message: string): string | null {
	const subject = message.split("\n")[0] ?? "";
	if (SUBJECT.test(subject) || BY_GIT.test(subject)) return null;
	return `"${subject}" is no Conventional Commit: "fix: …", "feat(engine): …", at most 100 characters after the colon.`;
}

/** What is weaker without a reason. `messages`: of every commit of the change. */
export function withoutReason(files: readonly ChangedFile[], messages: string): readonly string[] {
	const excused = [...messages.matchAll(/^Weakens: (\S+): \S.{9,}$/gm)].map(([, file]) => file);
	return files
		.filter(({ name, previousName }) => !(excused.includes(name) || excused.includes(previousName ?? "")))
		.flatMap((file) => whatIsWeakened([file], false))
		.filter((sentence) => !REASON_IN_PLACE.test(sentence));
}

/** The files of a `git diff`, as GitHub would list them. */
export function changedFiles(diff: string): readonly ChangedFile[] {
	return diff
		.split(/^diff --git /m)
		.slice(1)
		.map((part) => {
			const start = part.search(/^@@ /m);
			const patch = start < 0 ? null : part.slice(start);
			const head = start < 0 ? part : part.slice(0, start);
			const from = /^(?:--- a\/|rename from )(.+)$/m.exec(head)?.[1] ?? null;
			const to = /^(?:\+\+\+ b\/|rename to )(.+)$/m.exec(head)?.[1];
			const name = to ?? from ?? /^a\/(.+) b\/\1$/m.exec(head)?.[1] ?? "";
			return {
				name,
				status: statusIn(head),
				previousName: from === name ? null : from,
				changes: patch?.match(/^[+-]/gm)?.length ?? 0,
				patch,
			};
		});
}

function statusIn(head: string): string {
	if (/^new file/m.test(head)) return "added";
	if (/^deleted file/m.test(head)) return "removed";
	return /^rename from/m.test(head) ? "renamed" : "modified";
}

function git(...args: readonly string[]): string {
	const { status, stdout, stderr } = spawnSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 2 ** 28 });
	if (status !== 0) throw new Error(`git ${args[0]} failed: ${stderr}`);
	return stdout;
}

/** The list of known faults in a commit; one from before there was a list allows whatever the first one says. */
function knownAt(commit: string): Known {
	const list = "scripts/quality/known.json";
	if (git("ls-tree", commit, "--", list) === "") return { [list]: { "no list yet": Number.POSITIVE_INFINITY } };
	return JSON.parse(git("show", `${commit}:${list}`));
}

/** Reads files as they are in a commit; `""`: as they are staged. */
function fileAt(commit: string): (name: string) => string {
	return (name) => git("show", `${commit}:${name}`);
}

function faultsSince(where: string, until: string): readonly string[] {
	const past = sharedPast(where, until);
	if (past === null) {
		console.log(noPast(where));
		return [];
	}
	const files = besidesNewScripts(changedFiles(git(...DIFF, past, until)), {
		before: fileAt(past),
		after: fileAt(until),
	});
	return [
		...longer(knownAt(where), knownAt(until)),
		...withoutReason(files, git("log", "--format=%B", `${where}..${until}`)),
	];
}

async function faultsOf(
	what: string | undefined,
	where: string | undefined,
	until = "HEAD",
): Promise<readonly string[]> {
	if (what === "since" && where) return faultsSince(where, until);
	if (what !== "message" || !where) throw new Error("usage: commit.ts message <file> | since <commit> [<until>]");

	const message = await readFile(where, "utf8");
	const subject = subjectFault(message);
	// What a merge brings in was judged on its own branch, and is again on the whole pull request.
	const staged = BY_GIT.test(message) ? [] : changedFiles(git(...DIFF, "--cached"));
	const weaker = withoutReason(besidesNewScripts(staged, { before: fileAt("HEAD"), after: fileAt("") }), message);
	return [...(subject === null ? [] : [subject]), ...weaker];
}

if (import.meta.main) {
	const faults = await faultsOf(process.argv[2], process.argv[3], process.argv[4]);
	for (const fault of faults) console.error(fault);
	if (faults.some((fault) => !fault.startsWith('"')))
		console.error("Give the reason in the commit message, one line per file: Weakens: <file>: <why>");
	process.exitCode = faults.length > 0 ? 1 : 0;
}
