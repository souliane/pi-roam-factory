// The clone and the folders of the sessions, with real git.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Task } from "../../engine/shapes.ts";
import type { Repository } from "../../engine/things.ts";
import { Clone } from "../../engine/worktree.ts";
import { git, openOrigin, pushBranch, workFolder } from "./played-git.ts";
import { HEAD_1, PlayedGitHub } from "./played-github.ts";
import { placeOf } from "./shop.ts";

const ACME: Repository = {
	name: "acme/shop",
	url: "https://github.com/acme/shop",
	defaultBranch: "main",
	viewer: "dana",
	viewerName: "Dana",
	viewerEmail: "42+dana@users.noreply.github.com",
	mayWrite: true,
	isPublic: false,
	mergeMethod: "squash",
	mergeEach: "merge",
	newest: { head: "a".repeat(40), checks: "green", redChecks: [] },
};
const BRANCH = "factory/7-add-a-gift-card";
const FOLDER = workFolder("factory/7-add-a-gift-card");
const ISSUE = {
	key: "acme/shop#7",
	kind: "issue",
	number: 7,
	branch: BRANCH,
	state: "building",
	head: null,
	unsent: null,
} as const;
const PULL = {
	key: "acme/shop#12",
	kind: "pull",
	number: 12,
	branch: BRANCH,
	state: "fixing",
	head: null,
	unsent: null,
} as const;

let github: PlayedGitHub;
let clone: Clone;
/** Somebody else's clone, to push from. */
let work: string;
beforeEach(() => {
	github = new PlayedGitHub();
	work = openOrigin(github);
	clone = new Clone(github.run, ACME, github.clone);
});
afterEach(() => github.remove());

/** What a tick does before it starts a session. */
async function start(task: Task, head: string | null = null) {
	await clone.makeReady();
	return clone.prepare({ task, head }, task === "code" ? ISSUE : PULL, []);
}

/** Git as a session starts it. */
function inSession(folder: string, ...args: readonly string[]): string {
	const env = { ...process.env, GIT_CONFIG_GLOBAL: join(github.folder, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" };
	const { status, stdout, stderr } = spawnSync("git", args, { cwd: folder, env, encoding: "utf8" });
	assert.equal(status, 0, stderr);
	return stdout.trim();
}

const HELPER = "credential.https://github.com.helper";

/** A folder with a gh that signs in with the folder's name as its password. */
function bringGh(name: string): string {
	const folder = join(github.folder, name);
	mkdirSync(folder);
	const says = 'echo "username=dana"; echo "password=$(basename "$(dirname "$0")")"';
	writeFileSync(join(folder, "gh"), `#!/bin/sh\n[ "$*" = "auth git-credential get" ] && { ${says}; }\n`, {
		mode: 0o755,
	});
	return folder;
}

/** What git signs in to GitHub with in `folder`. */
function signInOf(folder: string): string {
	const env = {
		...process.env,
		GIT_CONFIG_GLOBAL: join(github.folder, "gitconfig"),
		GIT_CONFIG_NOSYSTEM: "1",
		GIT_TERMINAL_PROMPT: "0",
	};
	const input = "protocol=https\nhost=github.com\n\n";
	return spawnSync("git", ["credential", "fill"], { cwd: folder, env, input, encoding: "utf8" }).stdout;
}

function commit(folder: string, text: string): string {
	writeFileSync(join(folder, "gift.py"), text);
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", text);
	return git(folder, "rev-parse", "HEAD");
}

describe("the folder of a code session", () => {
	it("is made with the missing clone, on a branch of its own", async () => {
		const { folder, note } = await start("code");

		assert.equal(folder, placeOf(github, FOLDER));
		assert.equal(note, null);
		assert.equal(git(folder, "branch", "--show-current"), BRANCH);
		assert.equal(git(github.clone, "branch", "--show-current"), "main");
	});

	it("takes commits and pushes on a machine where git knows nobody", async () => {
		const { folder } = await start("code");

		inSession(folder, "commit", "--allow-empty", "-m", "Add a gift card");
		inSession(folder, "push", "origin", `HEAD:${BRANCH}`);

		assert.equal(inSession(folder, "log", "-1", "--format=%an <%ae>"), "Dana <42+dana@users.noreply.github.com>");
	});

	it("signs in with gh where the session's own search path has none, also after gh moved", async (t) => {
		const before = process.env.PATH;
		t.after(() => {
			process.env.PATH = before;
		});
		// A name a shell would take apart.
		for (const name of ["Dana's tools", "new tools"]) {
			process.env.PATH = `${bringGh(name)}:${before}`;
			const { folder } = await start("code");
			process.env.PATH = before;
			assert.match(signInOf(folder), new RegExp(`^password=${name}$`, "m"));
			assert.equal(git(folder, "config", "--local", "--get-all", HELPER).split("\n").length, 1);
		}
	});

	it("still knows its own line when it stopped before it noted what it wrote", async (t) => {
		const before = process.env.PATH;
		t.after(() => {
			process.env.PATH = before;
		});
		for (const name of ["old", "new"]) {
			process.env.PATH = `${bringGh(name)}:${before}`;
			await start("code");
			git(github.clone, "config", "--local", "factory.signin", "what stood there before");
			const { folder } = await start("code");
			process.env.PATH = before;
			assert.match(signInOf(folder), new RegExp(`^password=${name}$`, "m"));
		}
	});

	it("writes the path of gh over the bare name that stood there", async (t) => {
		const before = process.env.PATH;
		t.after(() => {
			process.env.PATH = before;
		});
		await clone.makeReady();
		git(github.clone, "config", "--local", "--replace-all", HELPER, "!gh auth git-credential");
		process.env.PATH = `${bringGh("tools")}:${before}`;
		const { folder } = await start("code");
		process.env.PATH = before;
		assert.match(signInOf(folder), /^password=tools$/m);
	});

	for (const own of [
		"store",
		"!GH_CONFIG_DIR=/srv/factory-gh gh auth git-credential",
		"!/srv/factory/gh auth git-credential",
	])
		it(`keeps a person's own way to sign in: ${own}`, async () => {
			await clone.makeReady();
			git(github.clone, "config", "--local", "--replace-all", HELPER, own);
			const { folder } = await start("code");
			assert.equal(git(folder, "config", "--local", "--get-all", HELPER), own);
		});

	it("keeps the empty line that tells git to forget the helpers of the person's settings", async (t) => {
		const before = process.env.PATH;
		t.after(() => {
			process.env.PATH = before;
		});
		await clone.makeReady();
		for (const [name, lines] of [
			["first", [""]],
			["second", ["", "!gh auth git-credential"]],
		] as const) {
			git(github.clone, "config", "--local", "--unset-all", HELPER);
			for (const line of lines) git(github.clone, "config", "--local", "--add", HELPER, line);
			const gh = bringGh(name);
			process.env.PATH = `${gh}:${before}`;
			const { folder } = await start("code");
			process.env.PATH = before;
			const all = spawnSync("git", ["config", "--local", "--get-all", HELPER], { cwd: folder, encoding: "utf8" });
			assert.equal(all.stdout, `\n!'${gh}/gh' auth git-credential\n`);
		}
	});

	it("keeps a name git knows already", async () => {
		writeFileSync(join(github.folder, "gitconfig"), "[user]\n\tname = Kim\n\temail = kim@acme.example\n");
		const { folder } = await start("code");

		assert.doesNotMatch(git(folder, "config", "--local", "--list"), /user\.email/);
	});

	it("goes on from what the first try left", async () => {
		const { folder } = await start("code");
		writeFileSync(join(folder, "gift.py"), "half done");

		assert.deepEqual(await start("code"), { folder, note: null });
		assert.equal(readFileSync(join(folder, "gift.py"), "utf8"), "half done");
	});

	it("starts from the newest main as long as it has no work of its own", async () => {
		const { folder } = await start("code");
		const newest = pushBranch(work, "main", "News");

		await start("code");

		assert.equal(git(folder, "rev-parse", "HEAD"), newest);
	});

	it("keeps commits that were never pushed, and says nothing of a main that went on", async () => {
		const { folder } = await start("code");
		const own = commit(folder, "Gift card");
		pushBranch(work, "main", "News");

		assert.equal((await start("code")).note, null);
		assert.equal(git(folder, "rev-parse", "HEAD"), own);
	});
});

describe("the folder of a review", () => {
	function pushPull(text: string): string {
		const head = pushBranch(work, "voucher", text);
		git(work, "push", "--quiet", "--force", "origin", "HEAD:refs/pull/12/head");
		return head;
	}

	it("holds exactly the head, and nothing of the review before", async () => {
		const first = pushPull("one");
		const { folder } = await start("review", first);
		assert.equal(folder, placeOf(github, "review-12"));
		assert.equal(git(folder, "rev-parse", "HEAD"), first);
		writeFileSync(join(folder, "leftover.txt"), "of the first review");

		const second = pushPull("two");
		assert.equal((await start("review", second)).folder, folder);
		assert.equal(git(folder, "rev-parse", "HEAD"), second);
		assert.equal(existsSync(join(folder, "leftover.txt")), false);
	});

	it("knows the branches as they are on GitHub now, which the head is compared with", async () => {
		const head = pushPull("one");
		await start("review", head);
		const main = pushBranch(work, "main", "News");
		const release = pushBranch(work, "release", "Older");

		const { folder } = await start("review", head);

		assert.equal(git(folder, "rev-parse", "HEAD"), head);
		assert.deepEqual(
			[git(folder, "rev-parse", "origin/main"), git(folder, "rev-parse", "origin/release")],
			[main, release],
		);
	});

	it("says in known words when GitHub doesn't hand the head out yet", async () => {
		await assert.rejects(start("review", HEAD_1), { message: /find remote ref refs\/pull\//, retry: false });

		pushPull("one");
		await assert.rejects(start("review", HEAD_1), {
			message: /invalid reference: |not a valid object/,
			retry: false,
		});
	});
});

describe("the folder of a repair", () => {
	it("is the one the branch was built in, at the newest commit on GitHub", async () => {
		const { folder } = await start("code");
		const head = pushBranch(work, BRANCH, "pushed");

		assert.deepEqual(await start("ship", head), { folder, note: null });
		assert.equal(git(folder, "rev-parse", "HEAD"), head);
	});

	it("is made from the branch on GitHub when nothing is here", async () => {
		const head = pushBranch(work, BRANCH, "pushed");

		assert.equal(git((await start("ship", head)).folder, "rev-parse", "HEAD"), head);
	});

	it("says so when it holds other work than the branch on GitHub", async () => {
		const { folder } = await start("code");
		const own = commit(folder, "never pushed");
		const head = pushBranch(work, BRANCH, "pushed by somebody else");

		assert.match((await start("ship", head)).note ?? "", /^This folder is not at origin\/factory\/7-add-a-gift-card/);
		assert.equal(git(folder, "rev-parse", "HEAD"), own);
	});

	it("says so when the branch on GitHub was rewritten", async () => {
		const first = pushBranch(work, BRANCH, "one");
		await start("ship", first);
		git(work, "reset", "--quiet", "--hard", "HEAD~1");
		const second = pushBranch(work, BRANCH, "one, better");

		assert.notEqual((await start("ship", second)).note, null);
	});
});

it("the head on GitHub is what git says", async () => {
	await clone.makeReady();
	assert.equal(await clone.headOnGitHub(BRANCH), null);
	const head = pushBranch(work, BRANCH, "one");
	assert.equal(await clone.headOnGitHub(BRANCH), head);
});

describe("what isn't the factory's", () => {
	function own(folder: string): string {
		mkdirSync(folder, { recursive: true });
		const thesis = join(folder, "thesis.txt");
		writeFileSync(thesis, "mine");
		return thesis;
	}

	it("stays, even where a review's folder would be, and the review says what is in the way", async () => {
		await clone.makeReady();
		const thesis = own(placeOf(github, "review-12"));
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");

		await clone.removeReview(PULL, { evenIfUnsaved: true });
		await assert.rejects(start("review", git(work, "rev-parse", "HEAD")), { message: /is in the way/, retry: false });

		assert.ok(existsSync(thesis));
	});

	it("stays inside another repository", async () => {
		await clone.makeReady();
		const thesis = own(placeOf(github, "review-12"));
		const other = join(github.folder, ".factory-worktrees");
		git(other, "init", "--quiet");
		git(other, "add", ".");
		git(other, "commit", "--quiet", "-m", "Mine");

		await clone.removeReview(PULL, { evenIfUnsaved: true });

		assert.ok(existsSync(thesis));
	});

	it("stays when it is a worktree of another clone", async () => {
		await clone.makeReady();
		git(work, "worktree", "add", "--quiet", "--detach", placeOf(github, "review-12"));

		await clone.removeReview(PULL, { evenIfUnsaved: true });

		assert.ok(existsSync(placeOf(github, "review-12")));
	});

	it("stays on the other side of a link", async () => {
		await clone.makeReady();
		const far = join(github.folder, "far");
		const thesis = own(join(far, "acme", "shop", "review-12"));
		symlinkSync(far, join(github.folder, ".factory-worktrees"));

		await clone.removeReview(PULL, { evenIfUnsaved: true });

		assert.ok(existsSync(thesis));
	});

	for (const folder of ["", "/", "//", "shop", ".", "..", "-rf", "/srv/../etc", "/srv/."])
		it(`is never reached from the clone folder “${folder}”`, () => {
			assert.throws(() => new Clone(github.run, ACME, folder), {
				name: "Trouble",
				message: /needs a full path/,
			});
		});
});

describe("the folders of two branches", () => {
	it("are apart, also when their names look alike or like a review's", () => {
		const folders = ["feat/x", "feat-x", "review-12"].map((branch) => clone.folderOf({ ...PULL, branch }, "ship"));
		assert.equal(new Set([...folders, clone.folderOf(PULL, "review")]).size, 4);
	});

	it("are one for building and repairing the same branch", () => {
		assert.equal(clone.folderOf(ISSUE, "code"), clone.folderOf(PULL, "ship"));
	});
});

describe("a folder a session left on another branch", () => {
	it("is back on the right one, and the other branch stays", async () => {
		const { folder } = await start("code");
		git(folder, "switch", "--quiet", "-c", "elsewhere");
		const other = commit(folder, "Something else");

		await start("code");

		assert.equal(git(folder, "branch", "--show-current"), BRANCH);
		assert.equal(git(folder, "rev-parse", "elsewhere"), other);
	});

	it("is back on it when the session renamed the branch", async () => {
		const { folder } = await start("code");
		git(folder, "branch", "-m", "better-name");

		await start("code");

		assert.equal(git(folder, "branch", "--show-current"), BRANCH);
	});

	it("is refused while it holds commits that are on no branch", async () => {
		const { folder } = await start("code");
		git(folder, "switch", "--quiet", "--detach");
		commit(folder, "On no branch");

		await assert.rejects(start("code"), { name: "Trouble", message: /are on no branch/ });
	});
});

describe("a folder that is there already", () => {
	function madeWith(origin: string): void {
		mkdirSync(github.clone);
		git(github.clone, "init", "--quiet");
		git(github.clone, "remote", "add", "origin", origin);
	}

	for (const origin of [
		"https://github.com/acme/shop",
		"https://github.com/Acme/Shop.git",
		"git@github.com:acme/shop.git",
		"ssh://git@github.com/acme/shop/",
	])
		it(`may be a clone of ${origin}`, async () => {
			madeWith(origin);
			await assert.doesNotReject(clone.mustBeTheRepository());
		});

	it("of another repository is an error that names it, without the sign-in", async () => {
		madeWith("https://dana:secret@github.com/acme/garden.git");
		await assert.rejects(clone.makeReady(), {
			message: `The folder ${github.clone} is a clone of https://github.com/acme/garden.git, not of acme/shop.`,
			retry: false,
		});
	});

	it("of a repository with a longer name is another one", async () => {
		madeWith("https://github.com/big-acme/shop");
		await assert.rejects(clone.makeReady(), { name: "Trouble" });
	});
});
