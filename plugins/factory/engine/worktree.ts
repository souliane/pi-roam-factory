// The clone, and one folder per piece of work: `.factory-worktrees/acme/shop/review-12` beside the clone, and
// `…/work-factory-7-gift-card-1a2b3c4d` for a branch. Whatever lies there is touched only when git says it is a worktree of
// this clone.

import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
	BARE_SIGN_IN,
	clone,
	exists,
	git,
	holdsSomething,
	isClean,
	removeFolder,
	signInWithGh,
	writeText,
} from "./gh.ts";
import { guardReview, guardWork, writeGuard } from "./guard.ts";
import { mustBeAlone, setKeptHere } from "./kept-here.ts";
import { PAGE_SCRIPT } from "./page-script.generated.ts";
import { removeBeside, tearDown } from "./provision.ts";
import type { RunProgram } from "./run.ts";
import { type Item, judges, type Start, type Task } from "./shapes.ts";
import type { Pull, PullBehind, Repository } from "./things.ts";
import { says, Trouble } from "./trouble.ts";

/** Where a session works, and what it has to know about it first. */
export type Place = { readonly folder: string; readonly note: string | null };

type Work = Pick<Item, "key" | "kind" | "number" | "branch" | "state" | "head" | "unsent">;

type RemoveWork = {
	/** The pull request it became, if any. */
	readonly pull: PullBehind | null;
	readonly evenIfUnsaved: boolean;
};

/** `null`: it isn't there. */
type Leftovers = { readonly folder: string | null; readonly branch: string | null };

export class Clone {
	readonly folder: string;
	/** What went wrong on the way and stopped nothing. */
	readonly notes: string[] = [];
	readonly #run: RunProgram;
	readonly #github: Repository;

	constructor(run: RunProgram, github: Repository, folder: string) {
		this.#run = run;
		this.#github = github;
		this.folder = folder.replace(/(?<=[^/])\/+$/, "");
		if (!isPlainPath(this.folder))
			throw new Trouble(
				`“${folder}” can't be the folder of ${github.name}: it needs a full path, such as /srv/shop.`,
			);
	}

	exists(): Promise<boolean> {
		return exists(this.#run, this.folder);
	}

	/** A branch has one folder, whether it is built or repaired. No branch can get the folder of a review. */
	folderOf({ key, number, branch }: Pick<Work, "key" | "number" | "branch">, task: Task): string {
		const all = `${posix.dirname(this.folder)}/.factory-worktrees/${this.#github.name}`;
		if (judges(task)) return `${all}/review-${reviewName({ key, number })}`;
		const name = branch ?? key;
		// Two branches may differ only in what a folder's name can't hold.
		const own = createHash("sha256").update(name).digest("hex").slice(0, 8);
		return `${all}/work-${name.replace(/[^\p{L}\p{N}_.-]+/gu, "-").slice(0, 80)}-${own}`;
	}

	async makeReady(): Promise<void> {
		if (!(await this.exists())) await clone(this.#run, this.#github.name, this.folder);
		await this.mustBeTheRepository();
		await this.#letSessionsCommitAndPush();
		await this.#nameTheDefaultBranch();
		await writeGuard(this.#run, this.folder, { defaultBranch: this.#github.defaultBranch });
	}

	/**
	 * Writes the guard as it is now where an earlier version of the factory left one, also while no session starts: one held
	 * the person's private words, and folders of sessions still point there.
	 */
	async renewGuard(): Promise<void> {
		if (!(await exists(this.#run, `${this.folder}/.git/factory-hooks`))) return;
		try {
			await writeGuard(this.#run, this.folder, { defaultBranch: this.#github.defaultBranch });
		} catch (error) {
			if (!(error instanceof Trouble)) throw error;
			this.notes.push(`${this.#github.name}: ${error.message}`);
		}
	}

	/** What git itself says; GitHub's other answers are a moment late after a push. */
	async headOnGitHub(branch: string): Promise<string | null> {
		return (await this.#git("ls-remote", "origin", `refs/heads/${branch}`)).split("\t")[0] || null;
	}

	/** `passages`: what no commit of the session may repeat. */
	async prepare(
		{ task, head }: Pick<Start, "task" | "head">,
		work: Work,
		passages: readonly string[],
	): Promise<Place> {
		const folder = this.folderOf(work, task);
		if (judges(task)) {
			await this.#checkOutHead(folder, work, head ?? "");
			await guardReview(this.#run, folder);
			await this.#keepHere(folder);
			return { folder, note: null };
		}
		const note = await this.#checkOutBranch(folder, work.branch ?? "");
		await guardWork(this.#run, folder, { branch: work.branch ?? "", passages });
		await this.#keepHere(folder);
		return { folder, note };
	}

	/** What a public repository's agents get and what they can do: `kept-here.ts`. */
	async #keepHere(folder: string): Promise<void> {
		const { isPublic } = this.#github;
		if (isPublic) await mustBeAlone(this.#run, folder);
		await setKeptHere(this.#run, folder, isPublic);
	}

	/** The names of those of `files` that are links at the commit in `folder`. */
	async linksIn(folder: string, files: readonly { readonly name: string }[]): Promise<ReadonlySet<string>> {
		if (files.length === 0) return new Set();
		const names = files.map(({ name }) => name);
		const listed = (
			await git(this.#run, folder, "--literal-pathspecs", "ls-tree", "-z", "HEAD", "--", ...names)
		).split("\0");
		const links = listed.filter((line) => line.startsWith("120000 "));
		return new Set(links.map((line) => line.slice(line.indexOf("\t") + 1)));
	}

	/** The whole change as a file beside the folder of its review, never inside it: the change could bring one of that name. */
	async writeChange(folder: string, { number, base, head }: Pick<Pull, "number" | "base" | "head">): Promise<string> {
		const file = changeBeside(folder);
		await this.#git("fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`);
		const plain = ["--no-ext-diff", "--no-textconv", "--no-color", `--output=${file}`];
		await this.#git("diff", ...plain, `refs/remotes/origin/${base}...${head}`, "--");
		if (!(await holdsSomething(this.#run, file)))
			throw new Trouble(`#${number} changes nothing against ${base}, so there is nothing to review.`);
		return file;
	}

	/** The script that looks for faults in a page, beside the folder of the review for the same reason. */
	async writePageScript(folder: string): Promise<string> {
		const file = pageScriptBeside(folder);
		await writeText(this.#run, file, PAGE_SCRIPT);
		return file;
	}

	/** What the red checks printed, in the folder's own git folder: it goes with it, and gets into no commit. */
	async writeCheckLogs(folder: string, text: string): Promise<string> {
		const file = (
			await git(this.#run, folder, "rev-parse", "--path-format=absolute", "--git-path", "factory-checks.log")
		).trim();
		await writeText(this.#run, file, text);
		return file;
	}

	async mustBeTheRepository(): Promise<void> {
		const origin = (await this.#git("remote", "get-url", "origin")).trim();
		const plain = origin
			.toLowerCase()
			.replace(/\/$/, "")
			.replace(/\.git$/, "");
		const name = this.#github.name.toLowerCase();
		if (!plain.endsWith(`/${name}`) && !plain.endsWith(`:${name}`))
			throw new Trouble(
				`The folder ${this.folder} is a clone of ${withoutSignIn(origin)}, not of ${this.#github.name}.`,
			);
	}

	/** `false`: somebody committed something in it, and that is kept. */
	async removeReview(work: Work, { evenIfUnsaved }: Pick<RemoveWork, "evenIfUnsaved">): Promise<boolean> {
		const number = reviewName(work);
		await this.#throwReviewAway(work);
		const kept = await this.#git("for-each-ref", "--format=%(refname)", keptOf(number), reviewedOf(number));
		const refs = kept.split("\n").filter((ref) => ref !== "" && (evenIfUnsaved || ref === reviewedOf(number)));
		for (const ref of refs) await this.#git("update-ref", "-d", ref);
		return evenIfUnsaved || !kept.includes(keptOf(number));
	}

	hasFolderFor(work: Work): Promise<boolean> {
		return this.#isOurs(this.folderOf(work, "code"));
	}

	/** Whether its folder, if there is one, holds nothing that nobody committed. */
	async isTidy(work: Work): Promise<boolean> {
		const folder = this.folderOf(work, "code");
		return !(await this.#isOurs(folder)) || isClean(this.#run, folder);
	}

	/** Takes the folder and the local branch away. `false`: it left them, since they hold work that is nowhere else. */
	async removeWork(work: Work, { pull, evenIfUnsaved }: RemoveWork): Promise<boolean> {
		const folder = this.folderOf(work, "code");
		const hasFolder = await this.#isOurs(folder);
		const hasBranch = await this.#hasOwnBranch(work.branch ?? "");
		if (!hasFolder && !hasBranch) return true;

		const there = { folder: hasFolder ? folder : null, branch: hasBranch ? `refs/heads/${work.branch}` : null };
		if (!evenIfUnsaved && !(await this.#isSaved(there, pull))) return false;
		if (hasFolder) await this.#throwAway(folder);
		if (hasBranch) await this.#git("branch", "-D", work.branch ?? "");
		return true;
	}

	/** Whether GitHub has all of it: what the folder holds and what the branch does. */
	async #isSaved({ folder, branch }: Leftovers, pull: PullBehind | null): Promise<boolean> {
		if (folder !== null && !(await isClean(this.#run, folder))) return false;
		const tips = folder === null ? [] : [await this.#commitIn(folder)];
		return this.#isOnGitHub(branch === null ? tips : [...tips, branch], pull);
	}

	/** One that was there before the factory came is a person's. */
	async #hasOwnBranch(branch: string): Promise<boolean> {
		if ((await this.#git("config", "--default", "", "--get", madeByUs(branch))).trim() === "") return false;
		return (await this.#git("for-each-ref", `refs/heads/${branch}`)).trim() !== "";
	}

	/** Only while it is still at `head`. `false`: somebody pushed to it since. */
	async removeFromGitHub(branch: string, head: string): Promise<boolean> {
		const now = await this.headOnGitHub(branch);
		if (now === null) return true;
		if (now !== head) return false;
		await this.#git("push", `--force-with-lease=${branch}:${head}`, "origin", `:refs/heads/${branch}`);
		return true;
	}

	/** Only in this clone's own settings, and never over a name that is there already. */
	async #letSessionsCommitAndPush(): Promise<void> {
		const { viewerName, viewerEmail } = this.#github;
		for (const [name, value] of [
			["user.name", viewerName],
			["user.email", viewerEmail],
		] as const)
			if ((await this.#git("config", "--default", "", "--get", name)).trim() === "")
				await this.#git("config", "--local", name, value);

		await this.#letSessionsSignIn();
	}

	/** Over what the factory wrote itself, since gh may lie elsewhere by now. Any other way to sign in is a person's. */
	async #letSessionsSignIn(): Promise<void> {
		const helper = "credential.https://github.com.helper";
		const set = (name: string) => this.#git("config", "--local", "--default", "", "--get", name);
		const now = (await set(helper)).trimEnd();
		const written = (await set(SIGN_IN_WRITTEN)).trimEnd();
		const signIn = await signInWithGh(this.#run);
		// The last: a stop between the two writes below left it.
		if (!["", BARE_SIGN_IN, written, signIn].includes(now)) return;

		// An empty line is no line that is missing: it tells git to forget the helpers of the person's own settings.
		if (now === "") await this.#git("config", "--local", "--add", helper, signIn);
		else if (now !== signIn)
			await this.#git("config", "--local", "--fixed-value", "--replace-all", helper, signIn, now);
		if (written !== signIn) await this.#git("config", "--local", SIGN_IN_WRITTEN, signIn);
	}

	/** As `git clone` does it: a clone a person made in another way, or before the branch was renamed, says it wrongly. */
	async #nameTheDefaultBranch(): Promise<void> {
		const { defaultBranch } = this.#github;
		await this.#git("symbolic-ref", "refs/remotes/origin/HEAD", `refs/remotes/origin/${defaultBranch}`);
	}

	async #checkOutHead(folder: string, work: Work, head: string): Promise<void> {
		const { number, unsent } = work;
		await this.#throwReviewAway(work);
		// The branches, too: the review compares the head with the one it goes to, as that is now.
		const branches = "+refs/heads/*:refs/remotes/origin/*";
		const itself = unsent === null ? [`+refs/pull/${number}/head:${reviewedOf(reviewName(work))}`] : [];
		await this.#git("fetch", "--prune", "origin", branches, ...itself);
		// One that isn't on GitHub yet is here alone, and stays as long as its review may need it.
		if (unsent !== null) await this.#git("update-ref", reviewedOf(reviewName(work)), head);
		await this.#addWorktree(folder, "--detach", folder, head);
	}

	async #checkOutBranch(folder: string, branch: string): Promise<string | null> {
		await this.#git("fetch", "--prune", "origin");
		await this.#git("worktree", "prune");
		const [local, remote] = [`refs/heads/${branch}`, `refs/remotes/origin/${branch}`];
		const known = (await this.#git("for-each-ref", "--format=%(refname)", local, remote)).split("\n");
		const isHere = known.includes(local);
		const isOnGitHub = known.includes(remote);
		const newest = `origin/${isOnGitHub ? branch : this.#github.defaultBranch}`;

		if (await this.#isOurs(folder)) await this.#switchTo(folder, branch, isHere ? null : newest);
		else if (isHere) await this.#addWorktree(folder, folder, branch);
		else await this.#addWorktree(folder, "--no-track", "-b", branch, folder, newest);
		if (!isHere) await this.#git("config", "--local", madeByUs(branch), "true");
		return !isHere || (await this.#catchUp(folder, newest)) || !isOnGitHub ? null : notTheNewest(newest);
	}

	/** A session may have left its folder on another branch. `from`: where the branch starts when there is none. */
	async #switchTo(folder: string, branch: string, from: string | null): Promise<void> {
		if ((await git(this.#run, folder, "branch", "--show-current")).trim() === branch) return;
		if (!(await this.#keepsItsCommits(folder)))
			throw new Trouble(`The folder ${folder} holds commits that are on no branch. Look at them there first.`);
		await git(this.#run, folder, "switch", ...(from === null ? [branch] : ["--no-track", "-c", branch, from]));
	}

	async #addWorktree(folder: string, ...args: readonly string[]): Promise<void> {
		try {
			await this.#git("worktree", "add", ...args);
		} catch (error) {
			if (!says(error, `'${folder}' already exists`)) throw error;
			throw new Trouble(
				`The folder ${folder} is in the way. The factory didn't make it, so it stays: move it elsewhere.`,
				{ cause: error },
			);
		}
	}

	/** Whether `folder` now holds `newest`. If not, an earlier session left work there. */
	async #catchUp(folder: string, newest: string): Promise<boolean> {
		// What isn't committed stays where it is, whatever a person set.
		return worked(git(this.#run, folder, "-c", "merge.autoStash=false", "merge", "--ff-only", newest));
	}

	/** A review changes nothing, but a person may have committed a repair there: that stays, on a ref of its own. */
	async #throwReviewAway(work: Pick<Work, "key" | "number" | "branch">): Promise<void> {
		const number = reviewName(work);
		const folder = this.folderOf(work, "review");
		await removeFolder(this.#run, changeBeside(folder));
		await removeFolder(this.#run, pageScriptBeside(folder));
		if (!(await this.#isOurs(folder))) return;
		const commit = await this.#commitIn(folder);
		const known = await this.#git("for-each-ref", "--format=%(refname)", reviewedOf(number));
		const added = [
			"rev-list",
			"--max-count=1",
			commit,
			"--not",
			"--remotes=origin",
			...known.split("\n").filter(Boolean),
		];
		if ((await this.#git(...added)).trim() !== "")
			await this.#git("update-ref", `${keptOf(number)}/${commit}`, commit);
		await this.#throwAway(folder);
	}

	/** Only what is ours; anything else stays. */
	async #throwAway(folder: string): Promise<void> {
		if (!(await this.#isOurs(folder))) return;
		await removeBeside(this.#run, folder);
		const failure = await tearDown(this.#run, folder);
		// The folder goes all the same: what carries its names has been ended.
		if (failure !== null) this.notes.push(`${this.#github.name}: ${failure}`);
		await removeFolder(this.#run, folder);
		if (await exists(this.#run, folder)) throw new Trouble(`The folder ${folder} can't be removed.`);
		await this.#git("worktree", "prune");
	}

	/** Whether `folder` itself is a worktree of this clone, as git says. */
	async #isOurs(folder: string): Promise<boolean> {
		if (!(await exists(this.#run, folder))) return false;
		const where = ["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir", "--show-prefix"];
		const [clones] = (await this.#git(...where)).split("\n");
		try {
			const [common, own, below] = (await git(this.#run, folder, ...where)).split("\n");
			return common === clones && own !== common && below === "";
		} catch (error) {
			if (!(error instanceof Trouble) || error.retry) throw error;
			// No repository: perhaps one of ours that was removed only in part.
			return (await this.#git("worktree", "list", "--porcelain")).split("\n").includes(`worktree ${folder}`);
		}
	}

	async #commitIn(folder: string): Promise<string> {
		return (await git(this.#run, folder, "rev-parse", "HEAD")).trim();
	}

	/** Whether a branch or a tag holds the commit `folder` is at. */
	async #keepsItsCommits(folder: string): Promise<boolean> {
		const holding = await this.#git("for-each-ref", "--count=1", "--contains", await this.#commitIn(folder));
		return holding.trim() !== "";
	}

	/** Whether GitHub has every commit of `tips`: on a branch, or in the pull request, also when it was squashed. */
	async #isOnGitHub(tips: readonly string[], pull: PullBehind | null): Promise<boolean> {
		await this.#git("fetch", "--prune", "origin");
		if (pull !== null) await this.#git("fetch", "origin", `refs/pull/${pull.number}/head`);
		const known = ["--remotes=origin", ...(pull === null ? [] : [pull.head])];
		return (await this.#git("rev-list", "--max-count=1", ...tips, "--not", ...known)).trim() === "";
	}

	#git(...args: readonly string[]): Promise<string> {
		return git(this.#run, this.folder, ...args);
	}
}

/** What the factory wrote for git to sign in with, in the clone's own settings. */
const SIGN_IN_WRITTEN = "factory.signin";

/** Git forgets it together with the branch. */
function madeByUs(branch: string): string {
	return `branch.${branch}.factory`;
}

function changeBeside(folder: string): string {
	return `${folder}.diff`;
}

function pageScriptBeside(folder: string): string {
	return `${folder}.pages.js`;
}

/** The commit a review was started for. */
function reviewedOf(number: string): string {
	return `refs/factory/reviewed/${number}`;
}

/** Commits somebody made in the folder of a review. */
function keptOf(number: string): string {
	return `refs/factory/kept/${number}`;
}

/** An issue and a pull request never share a number. A ticket has none. */
function reviewName({ key, number }: Pick<Item, "key" | "number">): string {
	return number === null ? key.replace(/^.*#/, "").replace(/[^A-Za-z0-9]+/g, "-") : String(number);
}

/** Whether `folder` is a full path to a named folder, written without detours. */
function isPlainPath(folder: string): boolean {
	return posix.isAbsolute(folder) && posix.normalize(folder) === folder && posix.basename(folder) !== "";
}

async function worked(attempt: Promise<unknown>): Promise<boolean> {
	try {
		await attempt;
		return true;
	} catch (error) {
		if (error instanceof Trouble) return false;
		throw error;
	}
}

function notTheNewest(newest: string): string {
	return (
		`This folder is not at ${newest}, the newest state on GitHub: it holds earlier work that doesn't fit onto it. ` +
		"Look at both with git and bring them together before anything else, without losing what is on GitHub."
	);
}

function withoutSignIn(url: string): string {
	return url.replace(/\/\/[^/@]*@/, "//");
}
