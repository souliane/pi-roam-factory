// What others brought to a change and the default branch has since, with real git: a lower piece takes out a test and is
// merged as one commit, so the point where the upper one left the default branch stays put.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { changedHere, stillChanged } from "../../engine/changed-here.ts";
import type { Start } from "../../engine/shapes.ts";
import type { ChangedFile } from "../../engine/weakened.ts";
import { git, openOrigin } from "./played-git.ts";
import { by, nodes, OUTSIDER, PlayedGitHub, type PlayedPull } from "./played-github.ts";
import { changed, nameForASecondLook } from "./samples.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

const BRANCH = "factory/7-add-a-gift-card";
const LONG = `${Array.from({ length: 20 }, (_, at) => `line ${at}`).join("\n")}\n`;
const GONE = "It deletes the tests in test/cart.test.js.";

/** What a commit writes; `null` for a file that goes. */
type Brought = Readonly<Record<string, string | null>>;

/** Writes `files` into `folder` and commits them. */
function commit(folder: string, files: Brought, message = "wip"): string {
	for (const [name, text] of Object.entries(files)) {
		if (text === null) rmSync(join(folder, name));
		else {
			mkdirSync(dirname(join(folder, name)), { recursive: true });
			writeFileSync(join(folder, name), text);
		}
	}
	git(folder, "add", "--all");
	git(folder, "commit", "--quiet", "--allow-empty", "-m", message);
	return git(folder, "rev-parse", "HEAD");
}

/** Both pieces change it, far enough apart for git to merge them. */
const both = (first: string, last: string) => `${first}\nb\nc\nd\ne\nf\ng\n${last}\n`;
const BOTH_PATCH = "@@ -1,8 +1,8 @@\n-a\n+A\n b\n c\n d\n e\n f\n g\n-h\n+H";

const BEFORE = {
	"test/cart.test.js": "it('adds', () => {});\n",
	"test/till.test.js": "it('pays', () => {});\n",
	"old name.txt": LONG,
	"gone.txt": "1\n",
	"both.txt": both("a", "h"),
};

/** What the lower piece brings. */
const LOWER = {
	"test/cart.test.js": null,
	"old name.txt": null,
	"new name.txt": LONG,
	"gone.txt": null,
	"lower.py": "low = 1\n",
	"both.txt": both("A", "h"),
};

const UPPER = { "upper.py": "up = 1\n", "both.txt": both("A", "H") };

/** Puts main on `commit` at GitHub. */
function onMain(work: string, commit: string): void {
	git(work, "push", "--quiet", "origin", `${commit}:refs/heads/main`);
}

/** `upper` goes on from the lower piece; `newest` is main with that one as one commit of its own. */
function stacked(github: PlayedGitHub, upperBrings: Brought = UPPER) {
	const work = openOrigin(github);
	const start = commit(work, BEFORE);
	onMain(work, start);
	git(work, "checkout", "--quiet", "--detach");
	commit(work, LOWER);
	const upper = commit(work, upperBrings);
	git(work, "checkout", "--quiet", "--detach", start);
	const newest = commit(work, LOWER, "Lower");
	onMain(work, newest);
	return { work, start, upper, newest };
}

function namesOf(files: readonly ChangedFile[]): readonly string[] {
	return files.map(({ name }) => name);
}

function played(test: TestContext): PlayedGitHub {
	const github = new PlayedGitHub();
	test.after(() => github.remove());
	return github;
}

/** The names of those of `files` that are a change still. */
async function still(github: PlayedGitHub, work: string, files: readonly ChangedFile[], onto: string, head: string) {
	return namesOf(files.filter(await stillChanged(github.run, work, onto, head)));
}

describe("what the default branch has in just this form", () => {
	it("is no file of the change: also one it took away, or under a new name; one that both changed stays", async (t) => {
		const github = played(t);
		const { work, upper, newest } = stacked(github);
		git(work, "checkout", "--quiet", "--detach", upper);
		const listed = await changedHere(github.run, work, { base: "main", head: upper });
		assert.deepEqual(namesOf(listed), [
			"both.txt",
			"gone.txt",
			"lower.py",
			"new name.txt",
			"test/cart.test.js",
			"upper.py",
		]);

		assert.deepEqual(await still(github, work, listed, newest, upper), ["both.txt", "upper.py"]);
	});

	it("is not a file of another mode or kind, one that only one of its names matches, or one nobody sees", async (t) => {
		const github = played(t);
		const { work, upper, newest } = stacked(github);
		git(work, "checkout", "--quiet", "--detach", newest);
		const onto = commit(work, { points: "lower.py" });
		git(work, "checkout", "--quiet", "--detach", upper);
		chmodSync(join(work, "new name.txt"), 0o755);
		// The same text, as a file there and as a link here: one hash, two kinds.
		symlinkSync("lower.py", join(work, "points"));
		const head = commit(work, {});
		const renamed = (name: string, previousName: string) => changed(name, null, { status: "renamed", previousName });
		const listed = [
			changed("new name.txt"),
			changed("points"),
			// The new name is the same on both sides, but the old one is still there.
			renamed("lower.py", "both.txt"),
			renamed("lower.py", "test/till.test.js"),
			// The old one is on neither side, but the new one differs.
			renamed("upper.py", "gone.txt"),
			changed("nowhere.py", null, { status: "added" }),
		];

		assert.deepEqual(await still(github, work, listed, onto, head), namesOf(listed));
	});

	it("is not a submodule with another commit, also where the settings tell git to pass it over", async (t) => {
		const github = played(t);
		const work = openOrigin(github);
		const point = (name: string, digit: string) =>
			git(work, "update-index", "--add", "--cacheinfo", `160000,${digit.repeat(40)},${name}`);
		const save = () => {
			git(work, "commit", "--quiet", "-m", "wip");
			return git(work, "rev-parse", "HEAD");
		};
		git(work, "config", "diff.ignoreSubmodules", "all");
		point("moved", "2");
		point("still", "2");
		const onto = save();
		point("moved", "3");
		const head = save();

		assert.deepEqual(await still(github, work, [changed("moved"), changed("still")], onto, head), ["moved"]);
	});

	it("takes nothing out where the clone lacks the newest commit, and leaves an empty list empty", async (t) => {
		const github = played(t);
		const { work, upper, newest } = stacked(github);
		const listed = [changed("lower.py", null, { status: "added" })];

		assert.deepEqual(await still(github, work, listed, "f".repeat(40), upper), ["lower.py"]);
		assert.deepEqual(await still(github, work, listed, newest, upper), []);
		assert.deepEqual(await still(github, work, [], newest, upper), []);
	});
});

/** As GitHub lists the files of the upper piece: since the point where it left main. */
const LISTED = [
	{ filename: "both.txt", status: "modified", patch: BOTH_PATCH },
	{ filename: "gone.txt", status: "removed", patch: "@@ -1 +0,0 @@\n-1" },
	{ filename: "lower.py", status: "added", patch: "@@ -0,0 +1 @@\n+low = 1" },
	{ filename: "new name.txt", status: "renamed", previous_filename: "old name.txt" },
	{ filename: "test/cart.test.js", status: "removed", patch: "@@ -1 +0,0 @@\n-it('adds', () => {});" },
	{ filename: "upper.py", status: "added", patch: "@@ -0,0 +1 @@\n+up = 1" },
];

/** #12, the upper piece, after the lower one was merged; GitHub names that commit as the newest of main. */
function onGitHub(test: TestContext, change: Partial<PlayedPull> = {}, brings: Brought = UPPER) {
	const shop = new Shop(test, { realGit: true });
	shop.settings = { ...shop.settings, merge: "by-itself" };
	const made = stacked(shop, brings);
	git(made.work, "push", "--quiet", "origin", `${made.upper}:refs/pull/12/head`, `${made.upper}:refs/heads/${BRANCH}`);
	shop.setMain("SUCCESS", made.newest);
	const pull = shop.addPull({ headRefOid: made.upper, headRefName: BRANCH, ...change });
	shop.files.set(12, LISTED);
	return { shop, pull, ...made };
}

function weakenedIn({ facts }: Start): readonly unknown[] {
	return (facts.weakened as readonly { readonly what: string }[]).map(({ what }) => what);
}

describe("a pull request on GitHub above one that was merged as one commit", () => {
	it("is looked through without what that one brought", async (t) => {
		const { shop, newest } = onGitHub(t);
		nameForASecondLook(shop, "*.py\nboth.txt\ngone.txt\n", newest);

		const start = startOf(await shop.tick("review"));

		assert.deepEqual([weakenedIn(start), shop.item(12).sensitive], [[], ["both.txt", "upper.py"]]);
	});

	it("is merged by itself where the factory may: no card says that something is checked less", async (t) => {
		const { shop, pull } = onGitHub(t);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(pull.ended, "merged");
	});

	it("still says what it takes out itself", async (t) => {
		const { shop } = onGitHub(t, {}, { ...UPPER, "test/till.test.js": null });
		const till = { filename: "test/till.test.js", status: "removed", patch: "@@ -1 +0,0 @@\n-it('pays', () => {});" };
		shop.files.set(12, [...LISTED, till]);

		const start = startOf(await shop.tick("review"));

		assert.deepEqual(weakenedIn(start), ["It deletes the tests in test/till.test.js."]);
	});

	it("is compared with the commit GitHub named, also where main has moved on in the clone", async (t) => {
		const { shop, work, start: before } = onGitHub(t);
		// The merge is taken back on main after GitHub answered: the review's fetch brings that.
		git(work, "checkout", "--quiet", "--detach", "origin/main");
		git(work, "checkout", "--quiet", before, "--", ".");
		onMain(work, commit(work, {}, "Take it back"));

		const start = startOf(await shop.tick("review"));

		assert.deepEqual(weakenedIn(start), []);
	});

	it("keeps its whole list where the one below isn't merged yet, or where it goes to another branch", async (t) => {
		const below = onGitHub(t);
		below.shop.setMain("SUCCESS", below.start);
		const other = onGitHub(t, { baseRefName: "next" });
		git(other.work, "push", "--quiet", "origin", `${other.newest}:refs/heads/next`);

		for (const { shop } of [below, other]) {
			const start = startOf(await shop.tick("review"));
			assert.deepEqual(weakenedIn(start), [GONE]);
		}
	});

	it("keeps its whole list where a stranger wrote it", async (t) => {
		const theirs = {
			...by(OUTSIDER, "Please."),
			isCrossRepository: true,
			headRepositoryOwner: { login: OUTSIDER },
			labels: nodes({ name: "factory" }),
		};
		const { shop } = onGitHub(t, theirs);
		await shop.tick("review");

		const start = startOf(await shop.answer("review", 12, "outsider", "Yes, go ahead"));

		assert.deepEqual(weakenedIn(start), [GONE]);
	});

	it("still says that GitHub's list is cut off, after files were left out of it", async (t) => {
		const { shop, newest } = onGitHub(t);
		nameForASecondLook(shop, "src/pay\nask VERSION\n", newest);
		const length = 3000 - LISTED.length;
		const more = Array.from({ length }, (_, at) => ({ filename: `docs/${at}.md`, status: "added" }));
		shop.files.set(12, [...LISTED, ...more]);

		await shop.tick("review");

		const { sensitive, asks } = shop.item(12);
		assert.match(`${sensitive}\n${asks}`, /^\(more files than GitHub lists.*\nIt has more files than GitHub lists/);
	});
});

/** #7 is being built in a real folder: main has `BEFORE`, and the factory's address leads to the played one. */
async function building(test: TestContext) {
	const shop = new Shop(test, { realGit: true });
	const work = openOrigin(shop);
	const way = `[url "${shop.origin}"]\n\tinsteadOf = https://github.com/acme/shop\n`;
	writeFileSync(join(shop.folder, "gitconfig"), way);
	const before = commit(work, BEFORE);
	onMain(work, before);
	shop.setMain("SUCCESS", before);
	shop.addIssue();
	const { folder } = startOf(await shop.tick("code"));
	return { shop, work, before, folder };
}

const BUILT = { kind: "pull request", title: "Add a gift card", text: "Customers can." };

describe("a piece that isn't on GitHub yet", () => {
	it("is looked through without what one below it brought, which was merged as one commit", async (t) => {
		const { shop, work, before, folder } = await building(t);
		// Its agent went on from the lower piece, which is then merged.
		commit(folder, LOWER);
		commit(folder, UPPER);
		const newest = commit(work, LOWER, "Lower");
		onMain(work, newest);
		shop.setMain("SUCCESS", newest);
		await shop.finish("code", 7, BUILT);

		const start = startOf(await shop.tick("review"));

		assert.deepEqual(weakenedIn(start), []);
		assert.equal(git(start.folder, "rev-parse", "HEAD^"), before, "its one commit goes on from where it left main");
		await shop.finish("review", 7, PASS);
		assert.deepEqual([shop.item(7).state, shop.item(7).weakened], ["ready", []]);
	});

	// The second time the clone's name for main holds that work already, while GitHub named the commit before.
	for (const isAhead of [false, true])
		it(`is compared with the work below that isn't merged yet${isAhead ? ", whatever the clone says" : ""}`, async (t) => {
			const { shop, folder } = await building(t);
			const below = commit(folder, { "test/new.test.js": "it('is new', () => {});\n" });
			git(folder, "push", "--quiet", "origin", "HEAD");
			// It takes that test out again, so neither it nor main has the file.
			commit(folder, { "test/new.test.js": null, "upper.py": "up = 1\n" });
			await shop.finish("code", 7, BUILT);
			if (isAhead) git(shop.origin, "update-ref", "refs/heads/main", below);

			const start = startOf(await shop.tick("review"));

			assert.deepEqual(weakenedIn(start), ["It deletes the tests in test/new.test.js."]);
		});
});
