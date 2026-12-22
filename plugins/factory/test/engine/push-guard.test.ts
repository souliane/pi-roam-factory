// What a session can't push, with real git and the real hook.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { Shop } from "./shop.ts";

const BRANCH = "factory/7-add-a-gift-card";
/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;

/** The folder of a session that builds issue #7. */
async function building(test: TestContext, change: (shop: Shop) => void = () => {}) {
	const shop = new Shop(test, { realGit: true });
	const work = openOrigin(shop);
	shop.settings = { ...shop.settings, privateWords: ["Globex", "J. Doe"] };
	change(shop);
	shop.addIssue();
	await shop.tick("code");
	const folder = shop.started.get("acme/shop#7")?.folder ?? "";
	return { shop, work, folder };
}

function commit(folder: string, text: string, message = "Gift card"): void {
	writeFileSync(join(folder, "gift.py"), text);
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", message);
}

function push(folder: string, ...to: readonly string[]): string {
	return git(folder, "push", "--quiet", ...(to.length === 0 ? ["origin", `HEAD:${BRANCH}`] : to));
}

const refused = (why: RegExp) => ({
	message: new RegExp(`The factory refuses this push: .*${why.source}`, why.flags),
});

describe("a session", () => {
	it("can push its own branch, once and again", async (t) => {
		const { shop, folder } = await building(t);
		commit(folder, "one");
		push(folder);
		commit(folder, "two");
		push(folder);

		assert.equal(git(shop.origin, "rev-parse", BRANCH), git(folder, "rev-parse", "HEAD"));
	});

	for (const [what, to] of [
		["the default branch", ["origin", "HEAD:main"]],
		["another branch", ["origin", "HEAD:kim/voucher"]],
		["a tag", ["origin", "HEAD:refs/tags/v1"]],
		["its branch and another one", ["origin", `HEAD:${BRANCH}`, "HEAD:main"]],
	] as const)
		it(`can't push ${what}`, async (t) => {
			const { shop, folder } = await building(t);
			commit(folder, "one");

			assert.throws(() => push(folder, ...to), refused(/only to its own branch/));
			assert.equal(git(shop.origin, "for-each-ref", "--format=%(refname)"), "refs/heads/main");
		});

	it("can't push to another place", async (t) => {
		const { shop, folder } = await building(t);
		commit(folder, "one");
		const other = join(shop.folder, "other.git");
		git(shop.folder, "init", "--quiet", "--bare", other);

		assert.throws(() => push(folder, other, `HEAD:${BRANCH}`), refused(/another place than origin/));
	});

	it("can't overwrite or delete what is on GitHub", async (t) => {
		const { folder } = await building(t);
		commit(folder, "one");
		push(folder);
		git(folder, "commit", "--quiet", "--amend", "-m", "Rewritten");

		assert.throws(() => push(folder, "--force", "origin", `HEAD:${BRANCH}`), refused(/overwrite commits/));
		assert.throws(() => push(folder, "origin", `:${BRANCH}`), refused(/would delete/));
	});

	it("can't push over commits it has never seen", async (t) => {
		const { folder, work } = await building(t);
		pushBranch(work, BRANCH, "by somebody else");
		commit(folder, "one");

		assert.throws(() => push(folder, "--force", "origin", `HEAD:${BRANCH}`), refused(/overwrite commits/));
	});

	it("can't push a secret, not even one a later commit takes out again", async (t) => {
		const { folder } = await building(t);
		commit(folder, `token = "${TOKEN}"`);
		commit(folder, "token = read()");

		assert.throws(() => push(folder), refused(/looks like a secret, beginning with ghp_a1\./));
	});

	it("can't push a secret in a file that git is told to take for binary", async (t) => {
		const { folder } = await building(t);
		writeFileSync(join(folder, ".gitattributes"), "* binary\n");
		commit(folder, `\0${TOKEN}`);

		assert.throws(() => push(folder), refused(/looks like a secret/));
	});

	it("can take a secret out that is on GitHub already", async (t) => {
		const { folder, work } = await building(t);
		pushBranch(work, "main", `# Shop\n${TOKEN}`);
		git(folder, "fetch", "--quiet");
		git(folder, "merge", "--quiet", "--ff-only", "origin/main");
		writeFileSync(join(folder, "README.md"), "# Shop\n");
		commit(folder, "one");

		assert.doesNotThrow(() => push(folder));
	});

	for (const [where, text, message] of [
		["a file", "for our client GLOBEX.", "Gift card"],
		["a message", "one", "- For J. Doe"],
		["the name of a file", "one", "Gift card"],
	] as const)
		it(`can't push a word of the private list in ${where}`, async (t) => {
			const { folder } = await building(t);
			if (where === "the name of a file") writeFileSync(join(folder, "globex-prices.txt"), "1");
			commit(folder, text, message);

			assert.throws(() => push(folder), refused(/private list: .*(globex|J\. Doe)/i));
		});

	it("can push a word that only holds one of the list", async (t) => {
		const { folder } = await building(t);
		commit(folder, "Globexian; J, Doe");
		assert.doesNotThrow(() => push(folder));
	});

	it("can push the words of the list where the repository is private", async (t) => {
		const { folder } = await building(t, (shop) => {
			shop.repository.isPrivate = true;
		});
		commit(folder, "for our client Globex");
		assert.doesNotThrow(() => push(folder));
	});

	it("is stopped by gitleaks where it is there", async (t) => {
		const { shop, folder } = await building(t);
		const programs = join(shop.folder, "bin");
		mkdirSync(programs);
		writeFileSync(join(programs, "gitleaks"), "#!/bin/sh\ngrep -q hush && exit 3\nexit 0\n");
		chmodSync(join(programs, "gitleaks"), 0o755);
		const path = process.env.PATH;
		t.after(() => {
			process.env.PATH = path;
		});
		process.env.PATH = `${programs}:${path}`;
		commit(folder, "hush");

		assert.throws(() => push(folder), refused(/gitleaks finds a secret/));
	});

	it("can't switch the guard off by setting hooks for the repository, and those still run", async (t) => {
		const { folder } = await building(t);
		const theirs = join(folder, ".husky");
		mkdirSync(theirs);
		for (const name of ["pre-commit", "pre-push"]) {
			writeFileSync(join(theirs, name), `#!/bin/sh\necho ${name} >> "$(git rev-parse --show-toplevel)/../ran"\n`);
			chmodSync(join(theirs, name), 0o755);
		}
		git(folder, "config", "core.hooksPath", ".husky");
		commit(folder, "one");

		assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
		push(folder);
		assert.equal(readFileSync(join(folder, "..", "ran"), "utf8"), "pre-commit\npre-push\n");
	});
});

describe("the guard", () => {
	it("lets the session of a review push nothing", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const headRefOid = pushBranch(work, "voucher", "one");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.addPull({ headRefName: "voucher", headRefOid });
		await shop.tick("review");
		const folder = shop.started.get("acme/shop#12")?.folder ?? "";
		commit(folder, "two");

		assert.throws(() => push(folder, "origin", "HEAD:voucher"), refused(/review pushes nothing/));
	});

	it("lets no hook out of the change run in the folder of its review", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		git(shop.folder, "clone", "--quiet", shop.origin, shop.clone);
		git(shop.clone, "config", "core.hooksPath", ".husky");
		mkdirSync(join(work, ".husky"));
		writeFileSync(join(work, ".husky", "post-checkout"), `#!/bin/sh\ntouch ${shop.folder}/ran\n`);
		chmodSync(join(work, ".husky", "post-checkout"), 0o755);
		git(work, "add", ".");
		const headRefOid = pushBranch(work, "voucher", "one");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.addPull({ headRefName: "voucher", headRefOid });
		await shop.tick("review");
		const folder = shop.started.get("acme/shop#12")?.folder ?? "";

		git(folder, "checkout", "--quiet", "origin/main");
		git(folder, "checkout", "--quiet", headRefOid);

		assert.equal(existsSync(join(folder, ".husky", "post-checkout")), true);
		assert.equal(existsSync(join(shop.folder, "ran")), false);
	});

	it("follows the list when it changes", async (t) => {
		const { shop, folder } = await building(t);
		shop.settings = { ...shop.settings, privateWords: ["Initech"] };
		await shop.finish("code", 7);
		commit(folder, "Initech");

		assert.throws(() => push(folder), refused(/Initech/));
	});

	it("is only for the factory's folders, not for a person in the clone", async (t) => {
		const { shop } = await building(t);
		commit(shop.clone, "by hand");
		assert.doesNotThrow(() => push(shop.clone, "origin", "HEAD:main"));
	});
});
