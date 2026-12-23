// Finished work leaves nothing behind: its folders, its local branch, and its branch on GitHub after a merge.

import { readPullBehind } from "./github.ts";
import type { RunProgram } from "./run.ts";
import type { Item } from "./shapes.ts";
import { BRANCH_PREFIX, type PullBehind, type Repository } from "./things.ts";
import { Trouble } from "./trouble.ts";
import type { Clone } from "./worktree.ts";

type Circumstances = {
	/** Until when work is kept that is nowhere else. `null`: no longer. */
	readonly keptUntil: string | null;
	/** Another open pull request goes into its branch. GitHub would close that one with the branch. */
	readonly isBuiltOn: boolean;
};

/** What it needs of a clone. */
export type Cleaned = Pick<
	Clone,
	"folderOf" | "hasFolderFor" | "removeCheck" | "removeFromGitHub" | "removeReview" | "removeWork"
>;

/** `left`: what is still there afterwards and why, in one sentence; `null`: nothing. Call it again until it is `null`. */
export type CleanedUp = { readonly left: string | null; readonly failed: boolean };

export async function cleanUp(
	run: RunProgram,
	repository: Repository,
	clone: Cleaned,
	item: Item,
	circumstances: Circumstances,
): Promise<CleanedUp> {
	try {
		return { left: await removeAll(run, repository, clone, item, circumstances), failed: false };
	} catch (error) {
		if (error instanceof Trouble) return { left: `It could not be cleaned up: ${error.message}`, failed: true };
		throw error;
	}
}

async function removeAll(
	run: RunProgram,
	repository: Repository,
	clone: Cleaned,
	item: Item,
	{ keptUntil, isBuiltOn }: Circumstances,
): Promise<string | null> {
	const evenIfUnsaved = keptUntil === null;
	if (!(await removeWhereItWasRead(clone, item, evenIfUnsaved)))
		return `Somebody committed something in the folder of its review. It is kept in the clone until ${keptUntil}.`;

	const { branch } = item;
	if (branch === null || !(isNamedByUs(branch) || (await clone.hasFolderFor(item)))) return null;
	const pull = await readPullBehind(run, repository.name, item);
	// A branch of the same name in a fork is somebody else's work.
	if (item.kind === "pull" && !pull?.isOwnBranch) return null;

	if (!(await clone.removeWork(item, { pull, evenIfUnsaved })))
		return `The folder ${clone.folderOf(item, "code")} holds work that is not on GitHub. It is kept until ${keptUntil}.`;
	if (item.state !== "merged" || pull === null || pull.author !== repository.viewer) return null;
	return removeMergedBranch(clone, { item, branch, pull, isBuiltOn });
}

/** The folder of its review, or of its check. `false`: somebody committed something there. */
async function removeWhereItWasRead(clone: Cleaned, item: Item, evenIfUnsaved: boolean): Promise<boolean> {
	if (item.kind === "pull") return clone.removeReview(item, { evenIfUnsaved });
	await clone.removeCheck(item);
	return true;
}

function isNamedByUs(branch: string): boolean {
	return branch.startsWith(BRANCH_PREFIX);
}

type MergedBranch = Pick<Circumstances, "isBuiltOn"> & {
	readonly item: Item;
	readonly branch: string;
	readonly pull: PullBehind;
};

async function removeMergedBranch(
	clone: Cleaned,
	{ item, branch, pull, isBuiltOn }: MergedBranch,
): Promise<string | null> {
	if (!isNamedByUs(branch)) return null;
	// The newest pull request of an issue's branch may be a later one than the merged.
	if (!pull.wasMerged && item.kind !== "pull") return null;
	if (!pull.wasMerged) return "GitHub doesn't show yet that it was merged, so its branch there stays for now.";
	if (isBuiltOn) return `Another pull request goes into its branch ${branch}, so the branch stays until that is done.`;
	return (await clone.removeFromGitHub(branch, pull.head))
		? null
		: `Somebody pushed to its branch ${branch} on GitHub after the merge, so the branch stays.`;
}
