// Finished pieces of work as one row of commits, with real git: what fits, what doesn't, and what a repaired one brings.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { otherWorkBelow } from "../../engine/changed-here.ts";
import { builtOnOpen, clashesWithBase, joinPieces, landingOf, type Piece } from "../../engine/landing.ts";
import { makeCommit, sendCommit } from "../../engine/one-commit.ts";
import { building, commit, NOT_ALLOWED, WORDS } from "./one-commit-kit.ts";
import { git, pushBranch } from "./played-git.ts";

/** Three pieces that were built beside each other, each its one commit. */
async function three(test: TestContext, files: readonly Readonly<Record<string, string>>[]) {
	const shop = await building(test);
	const { github, place, folder } = shop;
	const make = async (branch: string, title: string) => {
		const made = await makeCommit(github.run, place, { branch, base: "main", before: null }, { ...WORDS, title });
		assert.equal(made.kind, "made");
		return { key: branch, branch, commit: made.kind === "made" ? made.commit : "" };
	};
	const pieces: Piece[] = [];
	for (const [at, changes] of files.entries()) {
		const branch = `factory/${at + 7}`;
		git(folder, "checkout", "--quiet", "--no-track", "-b", branch, "origin/main");
		commit(folder, changes);
		pieces.push(await make(branch, `Piece ${at + 7}`));
	}
	const join = async (open: string | null = null, which = pieces) => {
		const joined = await joinPieces(github.run, place, { base: "main", open }, which);
		assert.ok(joined !== null);
		return joined;
	};
	const send = (branch: string, commits: readonly string[]) => {
		const what = { branch, base: "main", before: null, commit: commits.at(-1) ?? "", commits };
		return sendCommit(github.run, place, what, NOT_ALLOWED);
	};
	return { ...shop, pieces, make, join, send };
}

describe("finished pieces of work", () => {
	it("become a row of commits on the newest state, each with its own words, and nothing else goes out", async (t) => {
		const { github, work, join, send } = await three(t, [{ "a.py": "a" }, { "b.py": "b" }, { "c.py": "c" }]);
		pushBranch(work, "main", "# A new shop\n");
		const joined = await join();
		const { fits, conflicts, empty, parts } = joined;
		assert.deepEqual([conflicts, empty, parts], [[], [], []]);
		const commits = fits.map((each) => each.commit);
		assert.deepEqual(await join(), joined, "the same again");

		assert.deepEqual(await send("factory/landing-1", commits), { kind: "sent" });
		const log = git(github.origin, "log", "--format=%s", "--name-only", "main..factory/landing-1");
		assert.deepEqual(log.split("\n").filter(Boolean), ["Piece 9", "c.py", "Piece 8", "b.py", "Piece 7", "a.py"]);
		assert.equal(git(github.origin, "show", "factory/landing-1:README.md"), "# A new shop");
	});

	it("never bring a commit along that isn't one of them", async (t) => {
		const { join, send } = await three(t, [{ "a.py": "a" }, { "b.py": "b" }]);
		const [, second] = (await join()).fits;
		await assert.rejects(send("factory/landing-1", [second!.commit]), /would bring other commits along/);
	});

	it("stay out where they don't fit, or where nothing of them is left", async (t) => {
		const [one, two] = [{ "README.md": "# One\n" }, { "README.md": "# Two\n" }];
		const { join } = await three(t, [one, two, one, { "d.py": "d" }]);
		const { fits, conflicts, empty } = await join();
		assert.deepEqual([fits.map(({ key }) => key), empty], [["factory/7", "factory/10"], ["factory/9"]]);
		assert.deepEqual(
			conflicts.map(({ key, files, onto }) => [key, files, onto]),
			[["factory/8", ["README.md"], fits[0]!.commit]],
		);
	});

	it("stay out where the commit goes on from what their agent had pushed: it holds the rest alone", async (t) => {
		const { github, place, folder, join } = await three(t, [{ "a.py": "a" }]);
		git(folder, "checkout", "--quiet", "--no-track", "-b", "factory/8", "origin/main");
		commit(folder, { "x.py": "x" });
		const before = commit(folder, { "y.py": "y" });
		git(folder, "push", "--quiet", "origin", "HEAD:factory/8");
		commit(folder, { "z.py": "z" });
		const made = await makeCommit(github.run, place, { branch: "factory/8", base: "main", before }, WORDS);
		assert.equal(made.kind, "made");
		for (const [branch, which] of [
			["the rest", made.kind === "made" ? made.commit : ""],
			["nothing new", before],
		] as const) {
			const { fits, parts } = await join(null, [{ key: "8", branch, commit: which }]);
			assert.deepEqual([fits, parts], [[], ["8"]]);
		}
	});

	it("are repaired onto what is open, and then bring their own part alone", async (t) => {
		const files = [{ "README.md": "# One\n" }, { "README.md": "# Two\n" }];
		const { github, shop, folder, pieces, make, join, send } = await three(t, files);
		const [first, second] = pieces;
		assert.deepEqual(await send(first!.branch, [first!.commit]), { kind: "sent" });
		const [conflict] = (await join(first!.branch, [second!])).conflicts;
		assert.equal(conflict?.onto, first!.commit);

		assert.throws(() => git(folder, "merge", "--quiet", conflict!.onto));
		commit(folder, { "README.md": "# One and two\n" }, "Both");
		const again = await make(second!.branch, "Piece 8");
		const place = { base: "main", head: again.commit };
		assert.equal(await otherWorkBelow(github.run, shop, place), first!.commit);
		const [fit] = (await join(first!.branch, [again])).fits;
		assert.deepEqual([fit?.commit, fit?.isOnBase], [again.commit, false]);

		// Merged in the way of a repository that makes one new commit of it.
		git(folder, "checkout", "--quiet", "--detach", "origin/main");
		commit(folder, { "README.md": "# One\n" }, "Squashed");
		git(folder, "push", "--quiet", "origin", "HEAD:main");
		const [last] = (await join(null, [again])).fits;
		assert.deepEqual(await send("factory/landing-2", [last!.commit]), { kind: "sent" });
		assert.equal(git(github.origin, "rev-list", "--count", "main..factory/landing-2"), "1");
		assert.equal(git(github.origin, "show", "factory/landing-2:README.md"), "# One and two");
	});

	it("count as built on an open one where they were repaired onto it, unless they are set onto that one", async (t) => {
		const files = [{ "README.md": "# One\n" }, { "README.md": "# Two\n" }];
		const { github, place, folder, pieces, make, join, send } = await three(t, files);
		const [first, second] = pieces;
		await send(first!.branch, [first!.commit]);
		await join(first!.branch, [second!]);
		assert.throws(() => git(folder, "merge", "--quiet", first!.commit));
		commit(folder, { "README.md": "# One and two\n" }, "Both");
		const again = await make(second!.branch, "Piece 8");
		const open = [{ branch: first!.branch, head: first!.commit }];
		const waiting = (onto: string | null) =>
			builtOnOpen(github.run, place, { base: "main", open: onto }, open, [first!, again]);

		assert.deepEqual(await waiting(null), ["factory/8"]);
		assert.deepEqual(await waiting(first!.branch), []);
	});

	describe("that add a line at the end of the same list", () => {
		/** What comes of two such pieces, where the default branch says that a list keeps the lines of both. */
		async function listed(test: TestContext, attributes: string, bring = "") {
			const lists = [{ "CHANGELOG.md": "- One\n" }, { "CHANGELOG.md": "- Two\n" }].map((each) =>
				bring === "" ? each : { ...each, ".gitattributes": bring },
			);
			const shop = await three(test, lists);
			commit(shop.work, attributes === "" ? { "other.txt": "1" } : { ".gitattributes": attributes });
			git(shop.work, "push", "--quiet", "origin", "HEAD:main");
			return shop;
		}

		it("fit where the repository says so, and both lines are there", async (t) => {
			const { github, join, send } = await listed(t, "CHANGELOG.md merge=union\n");
			const { fits, conflicts } = await join();
			assert.deepEqual([fits.length, conflicts], [2, []]);
			await send(
				"factory/landing-1",
				fits.map((each) => each.commit),
			);
			assert.equal(git(github.origin, "show", "factory/landing-1:CHANGELOG.md"), "- One\n- Two");
		});

		it("don't where only a piece itself says so, or git can't be told", async (t) => {
			const own = await listed(t, "", "CHANGELOG.md merge=union\n");
			const [conflict] = (await own.join()).conflicts;
			assert.deepEqual(conflict?.files, ["CHANGELOG.md"], "a piece doesn't choose how it is joined");

			const { github, place, pieces } = await listed(t, "CHANGELOG.md merge=union\n");
			const old: typeof github.run = async (program) =>
				program.args.some((each) => each.startsWith("--attr-source"))
					? { code: 129, stdout: "", stderr: "unknown option: --attr-source=abc\nusage: git [-v | --version]" }
					: github.run(program);
			const joined = await joinPieces(old, place, { base: "main", open: null }, pieces);
			assert.deepEqual([joined?.fits.length, joined?.conflicts.length], [1, 1]);
		});
	});

	it("say nothing where git is too old for it", async (t) => {
		const { github, work, place, pieces } = await three(t, [{ "a.py": "a" }]);
		pushBranch(work, "main", "# A new shop\n");
		const run: typeof github.run = async (program) =>
			program.args.includes("merge-tree")
				? { code: 129, stdout: "", stderr: "usage: git merge-tree <base-tree> <branch1> <branch2>" }
				: github.run(program);
		assert.equal(await joinPieces(run, place, { base: "main", open: null }, pieces), null);
	});

	it("have a pull request of their own name, that of one alone as it was", () => {
		const [one, two] = [
			{ title: "Round the total", text: "Closes #8" },
			{ title: "Name it", text: "Closes #9" },
		];
		assert.deepEqual(landingOf("abcdef0123", [one]), { branch: "factory/landing-abcdef01", ...one });
		const { title, text } = landingOf("abcdef0123", [one, two]);
		assert.equal(title, "Name it (and 1 more)");
		assert.match(text, /^2 finished pieces.*\n\n## Round the total\n\nCloses #8\n\n## Name it\n\nCloses #9$/);
	});
});

type Shop = Awaited<ReturnType<typeof three>>;

const held = ({ github, place, pieces }: Shop, run = github.run) => clashesWithBase(run, place, "main", pieces);

/** What the clone has for the repairs to merge. */
const toMerge = ({ shop }: Shop) => git(shop, "for-each-ref", "--format=%(objectname)", "refs/factory/line");

/** As git before `version` says that it doesn't know `word`. */
function older({ github }: Shop, word: string, stderr: string): typeof github.run {
	return async (program) =>
		program.args.some((each) => each.startsWith(word)) ? { code: 129, stdout: "", stderr } : github.run(program);
}

describe("a piece held against the default branch", () => {
	it("clashes where both changed the same line, and its repair gets that commit to merge", async (t) => {
		const shop = await three(t, [{ "README.md": "# Gifts\n" }, { "b.py": "b" }]);
		const newest = pushBranch(shop.work, "main", "# A new shop\n");
		let fetched = 0;
		const counting: typeof shop.github.run = async (program) => {
			fetched += program.args.includes("fetch") && program.args.includes("github") ? 1 : 0;
			return shop.github.run(program);
		};

		const conflicts = await held(shop, counting);

		assert.deepEqual(conflicts, [{ key: "factory/7", onto: newest, files: ["README.md"] }]);
		assert.deepEqual([toMerge(shop), fetched], [newest, 1]);
	});

	it("is left as it is where the default branch changed another file", async (t) => {
		const shop = await three(t, [{ "a.py": "a" }]);
		pushBranch(shop.work, "main", "# A new shop\n");

		assert.deepEqual([await held(shop), toMerge(shop)], [[], ""]);
	});

	it("isn't tried where it was repaired to fit onto the open one, also once that is merged", async (t) => {
		const shop = await three(t, [{ "README.md": "# One\n" }, { "README.md": "# Two\n" }]);
		const { folder, work, pieces, make, join, send } = shop;
		const [first, second] = pieces;
		await send(first!.branch, [first!.commit]);
		await join(first!.branch, [second!]);
		assert.throws(() => git(folder, "merge", "--quiet", first!.commit));
		commit(folder, { "README.md": "# One and two\n" }, "Both");
		const again = { ...shop, pieces: [await make(second!.branch, "Piece 8")] };

		assert.deepEqual([await held(again), toMerge(again)], [[], first!.commit]);
		assert.equal((await join(first!.branch, again.pieces)).fits.length, 1);

		// Merged as one new commit with the same content.
		pushBranch(work, "main", "# One\n");
		assert.deepEqual([await held(again), toMerge(again)], [[], first!.commit]);
	});

	it("doesn't clash in a list that keeps both sides, and isn't looked at where git can't be told that", async (t) => {
		const shop = await three(t, [{ "CHANGELOG.md": "- One\n" }]);
		commit(shop.work, { "CHANGELOG.md": "- Two\n" });
		git(shop.work, "push", "--quiet", "origin", "HEAD:main");
		const unknown = "unknown option: --attr-source=abc\nusage: git [-v | --version]";

		assert.deepEqual(await held(shop, older(shop, "--attr-source", unknown)), []);
		assert.deepEqual(await held(shop, older(shop, "merge-tree", "usage: git merge-tree <base-tree>")), []);
		assert.equal((await held(shop)).length, 1, "without a word of the repository it does clash");

		commit(shop.work, { ".gitattributes": "CHANGELOG.md merge=union\n" });
		git(shop.work, "push", "--quiet", "origin", "HEAD:main");
		assert.deepEqual(await held(shop), []);
	});
});
