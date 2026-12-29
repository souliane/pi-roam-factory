// .factory/look-twice: what a repository names for a second look, read from its default branch and from nowhere else.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { check } from "../../engine/check.ts";
import { type Marks, readMarks } from "../../engine/look-twice.ts";
import type { RunProgram } from "../../engine/run.ts";
import { PlayedGitHub } from "./played-github.ts";
import { nameForASecondLook, SETTINGS } from "./samples.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const HEAD = "a".repeat(40);
const AT = { name: "acme/shop", newest: { head: HEAD, checks: "green", redChecks: [] } } as const;

function played(test: TestContext, lookTwice: string | null): PlayedGitHub {
	const github = new PlayedGitHub();
	test.after(() => github.remove());
	if (lookTwice !== null) nameForASecondLook(github, lookTwice);
	return github;
}

function unusable(trouble: string): Marks {
	return { patterns: ["*"], asked: ["*"], trouble };
}

function entry(change: object): object {
	return { name: "look-twice", type: "file", size: 10, sha: "look-twice", ...change };
}

describe("the file", () => {
	it("names a path or a pattern on each line; empty lines and those with # say nothing", async (t) => {
		const github = played(t, "# Money\r\n\r\n  src/pay  \n*.sql\n#src/old\n");
		assert.deepEqual(await readMarks(github.run, AT), { patterns: ["src/pay", "*.sql"], asked: [], trouble: null });
		const [folder] = github.calls;
		assert.ok(folder?.args.join(" ").includes(`contents/.factory?ref=${HEAD}`), "at the default branch's commit");
	});

	it("names what a person is asked about on the lines that begin with “ask”, and no second look for it", async (t) => {
		const github = played(t, "ask VERSION\n  Ask\t prices/*.csv\n# ask src\nask\nask   \nasking.py\nask.py\n");
		assert.deepEqual(await readMarks(github.run, AT), {
			patterns: ["asking.py", "ask.py"],
			asked: ["VERSION", "prices/*.csv", "", ""],
			trouble: null,
		});
	});

	it("names nothing where it isn't there", async (t) => {
		const nothing: Marks = { patterns: [], asked: [], trouble: null };
		assert.deepEqual(await readMarks(played(t, null).run, AT), nothing);
		const github = played(t, null);
		github.rest[`contents/.factory?ref=${HEAD}`] = [entry({ name: "setup" })];
		assert.deepEqual(await readMarks(github.run, AT), nothing);
	});

	it("counts as naming every file when a link or a file stands in the place of its folder", async (t) => {
		const github = played(t, null);
		for (const type of ["symlink", "file"]) {
			github.rest[`contents/.factory?ref=${HEAD}`] = entry({ name: ".factory", type });
			assert.deepEqual(await readMarks(github.run, AT), unusable(".factory is no folder"));
		}
	});

	for (const [what, change, content, trouble] of [
		["is a link", { type: "symlink" }, "", "it is no plain file"],
		["is a folder", { type: "dir" }, "", "it is no plain file"],
		["is too large", { size: 20_001 }, "", "it is too large"],
		["has too many lines", {}, "a\n".repeat(201), "it has more than 200 lines"],
		["is no text", {}, Buffer.from([0xff, 0xfe, 0x41]), "it isn't text in UTF-8"],
	] as const)
		it(`that ${what} counts as naming every file`, async (t) => {
			const github = played(t, "");
			github.rest[`contents/.factory?ref=${HEAD}`] = [entry(change)];
			github.rest["git/blobs/look-twice"] = { content: Buffer.from(content).toString("base64") };
			assert.deepEqual(await readMarks(github.run, AT), unusable(trouble));
		});
});

describe("the check of a repository", () => {
	async function warnings(github: PlayedGitHub): Promise<readonly string[]> {
		const run: RunProgram = (program) =>
			program.program === "sh"
				? Promise.resolve({ code: 0, stdout: "uid 1004\n", stderr: "" })
				: github.run(program);
		const input = { repository: "acme/shop", folder: github.clone, settings: SETTINGS, pi: null };
		return (await check(run, input)).warnings.map(({ text }) => text);
	}

	it("names a line that means no file", async (t) => {
		const github = played(t, "src/pay.py\nsrc/pays.py\n");
		const tree = { truncated: false, tree: [{ path: "src" }, { path: "src/pay.py" }] };
		github.rest[`git/trees/${HEAD}?recursive=1`] = tree;
		assert.deepEqual(await warnings(github), [
			".factory/look-twice in acme/shop names “src/pays.py”, and there is no such file or folder now.",
		]);
		tree.truncated = true;
		assert.deepEqual(await warnings(github), [], "nobody knows then");
	});

	it("names a line with “ask” that means no file, and one with nothing behind it", async (t) => {
		const github = played(t, "src/pays.py\nask src/pays.py\nask VERSION\nask\n");
		const tree = { truncated: false, tree: [{ path: "README.md" }] };
		github.rest[`git/trees/${HEAD}?recursive=1`] = tree;
		const named = ".factory/look-twice in acme/shop names";
		const bare =
			".factory/look-twice in acme/shop has a line “ask” with no file behind it, so it asks about nothing.";
		assert.deepEqual(await warnings(github), [
			`${named} “src/pays.py”, and there is no such file or folder now.`,
			`${named} “VERSION”, and there is no such file or folder now.`,
			bare,
		]);
		tree.truncated = true;
		assert.deepEqual(await warnings(github), [bare]);
	});

	it("says that every change gets a second look and a card while the file can't be used", async (t) => {
		assert.deepEqual(await warnings(played(t, "a\n".repeat(201))), [
			".factory/look-twice in acme/shop can't be used: it has more than 200 lines. Until then a second agent looks at every change, and you are asked before every merge.",
		]);
	});
});

describe("a change", () => {
	const change = (filename: string, status = "modified") => ({ filename, status, patch: "@@ -1 +1 @@\n-src/pay\n+a" });

	it("of the file itself needs a reason and a yes, and can't take itself out of a second look", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		nameForASecondLook(shop, "src/pay\n.factory/look-twice\n");
		const pull = shop.addPull();
		shop.files.set(12, [change(".factory/look-twice"), change("src/pay/voucher.py")]);
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, weakened: [{ id: 1, reason: "The folder is gone." }] });

		assert.deepEqual(shop.item(12).weakened, [
			"It changes .factory/look-twice, which names what a second agent or a person has to look at.\nThe review: The folder is gone.",
		]);
		assert.deepEqual(shop.item(12).sensitive, [".factory/look-twice", "src/pay/voucher.py"]);
		const [second] = (await shop.tick("review")).actions;
		assert.ok(second?.type === "start" && second.task === "second");
		await shop.finish("review", 12, { verdict: "pass", summary: "Nothing.", findings: [] });
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(pull.ended, null);
	});

	it("that puts a link in the place of the folder is asked for, also with Merge by itself", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		shop.files.set(12, [change(".factory", "added")]);
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, weakened: [{ id: 1, reason: "It leads to the tools." }] });
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(pull.ended, null);
	});

	it("isn't reviewed while GitHub doesn't say what the file holds", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		shop.refusals["contents/.factory"] = { stderr: "gh: Server Error (HTTP 500)" };
		await assert.rejects(shop.tick("review"), /500/);
	});
});
