// The files of a change that isn't on GitHub yet, in the form in which GitHub lists those of a pull request.

import { git } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import { type ChangedFile, linesOf } from "./weakened.ts";

const STATUS: Readonly<Record<string, string>> = { A: "added", D: "removed", R: "renamed" };
/** GitHub leaves out the lines of a file that is larger than this. */
const LONGEST = 200_000;

/** `folder`: a worktree at `head`. */
export async function changedHere(
	run: RunProgram,
	folder: string,
	{ base, head }: { readonly base: string; readonly head: string },
	builtOn: string | null = null,
): Promise<readonly ChangedFile[]> {
	const since = builtOn ?? (await git(run, folder, "merge-base", `refs/remotes/origin/${base}`, head)).trim();
	const plain = ["--no-color", "--no-ext-diff", "--no-textconv", "--find-renames", since, head, "--"];
	const names = namesIn(await git(run, folder, "diff", "--name-status", "-z", ...plain));
	// Without `m`: it ends a line also at a bare `\r`, U+2028 or U+2029, which a line or a name of a change can hold.
	const patches = (await git(run, folder, "diff", "--patch", ...plain))
		.split(/(?<=\n)(?=diff --git )/)
		.filter(Boolean);
	return names.map(({ status, name, previousName, blocks }) => {
		const parts = patches.splice(0, blocks).map(linesIn);
		const lines = parts.includes(null) ? null : parts.filter(Boolean).join("\n");
		return { name, status, previousName, changes: changesIn(lines), patch: lines };
	});
}

/** What the one commit `head` stands on, where that is other work in the line and not in `base` yet; else `null`. */
export async function otherWorkBelow(
	run: RunProgram,
	folder: string,
	{ base, head }: { readonly base: string; readonly head: string },
): Promise<string | null> {
	const below = (await git(run, folder, "rev-parse", `${head}^`)).trim();
	const missing = await git(run, folder, "rev-list", "--max-count=1", below, "--not", `refs/remotes/origin/${base}`);
	return missing.trim() === "" ? null : below;
}

type Named = Pick<ChangedFile, "name" | "status" | "previousName"> & {
	/** In the patch. Of a file that becomes a symlink, or stops being one (`T`), git writes what goes and what comes. */
	readonly blocks: number;
};

/** `M∅name∅`, and of a renamed file `R090∅old∅new∅`. */
function namesIn(listed: string): readonly Named[] {
	return [...listed.matchAll(/(?:R\d*\0([^\0]+)|([A-Z])\d*)\0([^\0]+)\0/g)].map(
		([, old, letter = "R", name = ""]) => ({
			name,
			status: STATUS[letter] ?? "modified",
			previousName: old ?? null,
			blocks: letter === "T" ? 2 : 1,
		}),
	);
}

/** `null`: it is no text, or too much of it. Empty: only its name or its mode changed. */
function linesIn(patch: string): string | null {
	const from = patch.search(/(?<=\n)@@ /);
	if (from < 0) return /\nBinary files /.test(patch) ? null : "";
	return patch.length > LONGEST ? null : patch.slice(from).trimEnd();
}

/** Every line and every name that the change brings, each with its place. */
export function broughtBy(files: readonly ChangedFile[]): readonly { readonly place: string; readonly text: string }[] {
	return files.flatMap(({ name, status, patch }) => [
		...(status === "removed" ? [] : [{ place: `the name of ${name}`, text: name }]),
		...linesOf(patch, "+").map(({ number, text }) => ({ place: `${name}:${number}`, text })),
	]);
}

/** What no search and no diff shows: whoever reads the change has to open it, or say that they can't. */
export function unreadableIn(files: readonly ChangedFile[]): readonly string[] {
	return files.filter(({ patch, status }) => patch === null && status !== "removed").map(({ name }) => name);
}

function changesIn(lines: string | null): number {
	return lines === null ? 0 : lines.split("\n").filter((line) => /^[+-]/.test(line)).length;
}
