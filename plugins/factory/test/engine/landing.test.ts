// Finished pieces of work as one row of commits, with real git: what fits, what doesn't, and what a repaired one brings.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join as joinPath } from "node:path";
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
		const built = { branch, base: "main", before: null, former: null };
		const made = await makeCommit(github.run, place, built, { ...WORDS, title });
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
		const built = { branch: "factory/8", base: "main", before, former: null };
		const made = await makeCommit(github.run, place, built, WORDS);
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

/** #7 is open, #8 was repaired onto it, and #9 onto the row with #8 in it. */
async function row(test: TestContext) {
	const files = [7, 8, 9].map((number) => ({ "README.md": `# ${number}\n`, [`${number}.py`]: `${number}` }));
	const shop = await three(test, files);
	const { github, place, folder, pieces, send, join } = shop;
	const [first, second, third] = pieces;
	await send(first!.branch, [first!.commit]);

	/** Its session merges or begins anew, as `how` says, and keeps `text`. */
	const solve = (branch: string, how: readonly string[], text: string) => {
		git(folder, "checkout", "--quiet", branch);
		assert.throws(() => git(folder, ...how));
		writeFileSync(joinPath(folder, "README.md"), text);
		git(folder, "add", "--all");
		git(folder, "-c", "core.editor=true", "commit", "--quiet", "--no-edit");
	};
	const made = async (piece: Piece, before: string | null = null) => {
		const built = { branch: piece.branch, base: "main", before, former: piece.commit };
		return makeCommit(github.run, place, built, { ...WORDS, title: `Piece ${piece.key.slice(-1)}` });
	};
	const repaired = async (piece: Piece, onto: string, text: string): Promise<Piece> => {
		git(folder, "checkout", "--quiet", piece.branch);
		git(folder, "reset", "--quiet", "--hard", onto);
		solve(piece.branch, ["cherry-pick", piece.commit], text);
		const answer = await made(piece);
		assert.ok(answer.kind === "made", answer.kind);
		return { ...piece, commit: answer.commit };
	};

	const [on7] = (await join(first!.branch, [second!])).conflicts;
	assert.deepEqual([on7?.commit, on7?.onto], [second!.commit, first!.commit]);
	const eight = await repaired(second!, first!.commit, "# 7\n# 8\n");
	const [on8] = (await join(first!.branch, [eight, third!])).conflicts;
	const nine = await repaired(third!, on8!.onto, "# 7\n# 8\n# 9\n");
	return { ...shop, eight, nine, onRow: on8!.onto, solve, made, repaired };
}

type Row = Awaited<ReturnType<typeof row>>;

/** Somebody gets `commits` into the default branch as GitHub may: written anew, under other numbers. */
function intoMain({ work, folder }: Row, ...commits: readonly string[]): string {
	git(work, "fetch", "--quiet", folder, ...commits);
	git(work, "checkout", "--quiet", "-B", "main", "origin/main");
	git(work, "cherry-pick", ...commits);
	git(work, "push", "--quiet", "origin", "HEAD:main");
	return git(work, "rev-parse", "HEAD");
}

/** Somebody else's line, at the place where #9 has its own. */
function clashingMain({ work }: Row): void {
	commit(work, { "README.md": "# 7\n# New\n" });
	git(work, "push", "--quiet", "origin", "HEAD:main");
}

describe("the repair of a finished piece that stood on other work", () => {
	const UNFIT = (piece: Piece, onto: string) => ({ kind: "unfit", commit: piece.commit, onto });

	it("is made for a finding of its review while that row holds, its agent's own commits and all", async (t) => {
		const { folder, shop, nine, made } = await row(t);
		git(folder, "checkout", "--quiet", nine.branch);
		commit(folder, { "9.py": "mended" });

		const answer = await made(nine);

		assert.ok(answer.kind === "made", answer.kind);
		assert.equal(git(shop, "diff", "--name-only", `${answer.commit}^`, answer.commit), "9.py\nREADME.md");
	});

	it("takes its own part alone where the other work stays behind, and it fits", async (t) => {
		const shop = await row(t);
		intoMain(shop, shop.pieces[0]!.commit);
		clashingMain(shop);
		const [conflict] = (await shop.join(null, [shop.nine])).conflicts;

		const anew = await shop.repaired(shop.nine, conflict!.onto, "# 7\n# New\n# 9\n");

		assert.deepEqual((await shop.join(null, [anew])).conflicts, []);
		const names = git(shop.shop, "diff", "--name-only", conflict!.onto, anew.commit);
		assert.equal(names, "9.py\nREADME.md");
	});

	it("is refused where its agent rebased the other work along", async (t) => {
		const shop = await row(t);
		intoMain(shop, shop.pieces[0]!.commit);
		clashingMain(shop);
		const [conflict] = (await shop.join(null, [shop.nine])).conflicts;
		git(shop.folder, "checkout", "--quiet", shop.nine.branch);
		git(shop.folder, "reset", "--quiet", "--hard", shop.nine.commit);
		assert.throws(() => git(shop.folder, "rebase", "--quiet", "--onto", conflict!.onto, `${shop.pieces[0]!.commit}`));
		git(shop.folder, "checkout", "--theirs", "README.md");
		git(shop.folder, "add", "--all");
		while (git(shop.folder, "status").includes("rebase in progress"))
			git(shop.folder, "-c", "core.editor=true", "rebase", "--continue");

		assert.deepEqual(await shop.made(shop.nine), UNFIT(shop.nine, conflict!.onto));
	});

	it("is not refused after a merge where the other work got in meanwhile, under other numbers", async (t) => {
		const shop = await row(t);
		intoMain(shop, shop.pieces[0]!.commit, shop.eight.commit);
		clashingMain(shop);
		const [conflict] = (await shop.join(null, [shop.nine])).conflicts;
		shop.solve(shop.nine.branch, ["merge", "--quiet", conflict!.onto], "# 7\n# New\n# 9\n");

		assert.equal((await shop.made(shop.nine)).kind, "made");
	});

	it("is refused where its agent only got as far as the reset, so that its work isn't taken for gone", async (t) => {
		const shop = await row(t);
		intoMain(shop, shop.pieces[0]!.commit);
		clashingMain(shop);
		const [conflict] = (await shop.join(null, [shop.nine])).conflicts;
		git(shop.folder, "checkout", "--quiet", shop.nine.branch);

		for (const at of [conflict!.onto, `${conflict!.onto}^`]) {
			git(shop.folder, "reset", "--quiet", "--hard", at);
			assert.deepEqual(await shop.made(shop.nine), UNFIT(shop.nine, conflict!.onto));
		}
	});

	it("is not held to this where its agent pushed some of it: that goes on from there", async (t) => {
		const shop = await row(t);
		git(shop.folder, "checkout", "--quiet", shop.nine.branch);
		git(shop.folder, "push", "--quiet", "origin", `HEAD:${shop.nine.branch}`);
		const before = git(shop.folder, "rev-parse", "HEAD");
		intoMain(shop, shop.pieces[0]!.commit);
		clashingMain(shop);
		await shop.join(null, [shop.nine]);
		commit(shop.folder, { "9.py": "mended" });

		assert.equal((await shop.made(shop.nine, before)).kind, "made");
	});
});

/** #8 once more, with other changes: every version of a piece has the same words. */
async function newerEight({ folder, eight, made }: Row): Promise<Piece> {
	git(folder, "checkout", "--quiet", eight.branch);
	git(folder, "rm", "--quiet", "8.py");
	commit(folder, { "README.md": "# 7\n# 8 anew\n" });
	const answer = await made(eight);
	assert.ok(answer.kind === "made", answer.kind);
	return { ...eight, commit: answer.commit };
}

/** Where that version is when #9 clashes. Each answers what #9 has to fit onto. */
const NEWER_IS: Readonly<Record<string, (shop: Row, newer: Piece) => Promise<string>>> = {
	"on the default branch": async (shop, newer) => {
		intoMain(shop, shop.pieces[0]!.commit, newer.commit);
		return (await shop.join(null, [shop.nine])).conflicts[0]!.onto;
	},
	"in the row it has to fit onto": async ({ join, pieces, nine }, newer) =>
		(await join(pieces[0]!.branch, [newer, nine])).conflicts[0]!.onto,
	"in the open pull request": async ({ folder, join, nine }, newer) => {
		git(folder, "push", "--quiet", "origin", `${newer.commit}:refs/heads/factory/landing-1`);
		return (await join("factory/landing-1", [nine])).conflicts[0]!.onto;
	},
};

describe("the repair of a finished piece that holds an older version of the other work", () => {
	for (const [where, clashes] of Object.entries(NEWER_IS))
		it(`is refused until it takes its own part alone, where the newer one is ${where}`, async (t) => {
			const shop = await row(t);
			const { folder, nine, made, pieces } = shop;
			const onto = await clashes(shop, await newerEight(shop));
			const merge = ["merge", "--quiet", "-X", "ours", onto];
			const rebase = ["rebase", "--quiet", "-X", "theirs", "--onto", onto, pieces[0]!.commit];

			for (const how of [merge, rebase]) {
				git(folder, "checkout", "--quiet", nine.branch);
				git(folder, "reset", "--quiet", "--hard", nine.commit);
				git(folder, ...how);
				assert.deepEqual(await made(nine), { kind: "unfit", commit: nine.commit, onto }, how[0]);
			}

			const anew = await shop.repaired(nine, onto, "# 7\n# 8 anew\n# 9\n");
			assert.equal(git(shop.shop, "diff", "--name-only", onto, anew.commit), "9.py\nREADME.md");
		});
});

type Shop = Awaited<ReturnType<typeof three>>;

const held = ({ github, place, pieces }: Shop, run = github.run) => clashesWithBase(run, place, "main", pieces);

/** What the clone has for the repairs to fit onto. */
const toMerge = ({ shop }: Shop) => git(shop, "for-each-ref", "--format=%(objectname)", "refs/factory/line");

/** As git before `version` says that it doesn't know `word`. */
function older({ github }: Shop, word: string, stderr: string): typeof github.run {
	return async (program) =>
		program.args.some((each) => each.startsWith(word)) ? { code: 129, stdout: "", stderr } : github.run(program);
}

describe("a piece held against the default branch", () => {
	it("clashes where both changed the same line, and its repair gets that commit to fit onto", async (t) => {
		const shop = await three(t, [{ "README.md": "# Gifts\n" }, { "b.py": "b" }]);
		const newest = pushBranch(shop.work, "main", "# A new shop\n");
		let fetched = 0;
		const counting: typeof shop.github.run = async (program) => {
			fetched += program.args.includes("fetch") && program.args.includes("github") ? 1 : 0;
			return shop.github.run(program);
		};

		const conflicts = await held(shop, counting);

		const { commit } = shop.pieces[0]!;
		assert.deepEqual(conflicts, [{ key: "factory/7", commit, onto: newest, files: ["README.md"] }]);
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
