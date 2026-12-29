// What a commit or a pull request must say: `node scripts/quality/commit.ts message <file>` for the hook, `since <commit>
// [<until>]` for CI and the gate. The subject is a Conventional Commit. And whatever makes a check weaker or may bring a
// package, found by the same code the factory uses on others, gives its reason: in place, or in a line
// `Weakens: <file>: <why>` of the message.
// CI also takes that line from the text of the pull request, in WORDS: a commit of the factory's own is its title alone.

import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { type ChangedFile, whatIsWeakened } from "../../plugins/factory/engine/weakened.ts";
import { moreSettings, type Settings, settingsIn } from "./fewer.ts";
import { git } from "./git.ts";
import { changeIn, growthFault, inWords, isProduct, wholeFault } from "./lines.ts";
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

/** What is weaker, or may bring a package, without a reason. `messages`: of every commit of the change. */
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

/** Reads files as they are in a commit; `""`: as they are staged. */
function fileAt(commit: string): (name: string) => string {
	return (name) => git("show", `${commit}:${name}`);
}

/** The settings listed in a commit, or in what is staged (`""`); `null`: from before there was a list. */
function settingsAt(commit: string): Settings | null {
	const list = "scripts/quality/settings.txt";
	const isThere = spawnSync("git", ["cat-file", "-e", `${commit}:${list}`], { cwd: ROOT }).status === 0;
	return isThere ? settingsIn(fileAt(commit)(list)) : null;
}

const changeOf = (...range: readonly string[]) => changeIn(git("diff", "--numstat", "-z", "--find-renames", ...range));

function linesFaults(range: readonly string[], messages: string): readonly string[] {
	const change = changeOf(...range);
	console.log(inWords(change));
	const fault = growthFault(change, messages);
	return fault === null ? [] : [fault];
}

/** The whole of the product, with all that is new since `past`. */
function wholeFaults(past: string, until: string, messages: string): readonly string[] {
	const file = "scripts/quality/most-lines.txt";
	const mostAt = (commit: string) =>
		git("ls-tree", commit, "--", file) === "" ? null : Number(fileAt(commit)(file).trim());
	const most = mostAt(until);
	if (most === null) return [];
	const counts = git("grep", "--count", "-I", "", until, "--", "plugins").trim().split("\n");
	const lines = counts
		.map((line) => /^[^:]+:(.+):(\d+)$/.exec(line) ?? [])
		.filter(([, name = ""]) => isProduct(name))
		.reduce((sum, [, , count]) => sum + Number(count), 0);
	const fault = wholeFault({ ...changeOf(past, until), lines, most, mostBefore: mostAt(past) }, messages);
	return fault === null ? [] : [fault];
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
	const messages = `${git("log", "--format=%B", `${where}..${until}`)}\n${process.env.WORDS ?? ""}`;
	return [
		...moreSettings(settingsAt(past), settingsAt(until), messages),
		...linesFaults([past, until], messages),
		...wholeFaults(past, until, messages),
		...withoutReason(files, messages),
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
	const isMerge = spawnSync("git", ["rev-parse", "--quiet", "--verify", "MERGE_HEAD"], { cwd: ROOT }).status === 0;
	if (isMerge || BY_GIT.test(message)) return subject === null ? [] : [subject];
	const staged = besidesNewScripts(changedFiles(git(...DIFF, "--cached")), {
		before: fileAt("HEAD"),
		after: fileAt(""),
	});
	const weaker = withoutReason(staged, message);
	const more = moreSettings(settingsAt("HEAD"), settingsAt(""), message);
	return [...(subject === null ? [] : [subject]), ...weaker, ...more, ...linesFaults(["--cached"], message)];
}

if (import.meta.main) {
	const faults = await faultsOf(process.argv[2], process.argv[3], process.argv[4]);
	for (const fault of faults) console.error(fault);
	if (faults.some((fault) => !fault.startsWith('"')))
		console.error(
			"Give the reason in the commit message or the pull request's text, one line per file: Weakens: <file>: <why>",
		);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
