// What a session can't push, with real git and the real hook.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { setUp } from "../../engine/provision.ts";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { Shop } from "./shop.ts";

const BRANCH = "factory/7-add-a-gift-card";
/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;

/** The folder of a session that builds issue #7. */
async function building(test: TestContext, change: (shop: Shop) => void = () => {}) {
	const shop = new Shop(test, { realGit: true });
	const work = openOrigin(shop);
	shop.repository.isPrivate = false;
	shop.settings = { ...shop.settings, privateWords: ["Globex", "J. Doe", "O'Neill"] };
	change(shop);
	shop.addIssue();
	await shop.tick("code");
	const folder = shop.started.get("acme/shop#7")?.folder ?? "";
	return { shop, work, folder };
}

function commit(folder: string, text: string, message = "Gift card"): void {
	// First, since it says so when there is no folder.
	git(folder, "status");
	writeFileSync(join(folder, "gift.py"), text);
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", message);
}

function writeSetup(folder: string, lines: string): void {
	mkdirSync(join(folder, ".factory"), { recursive: true });
	writeFileSync(join(folder, ".factory", "setup"), `#!/bin/sh\n${lines}\n`);
	chmodSync(join(folder, ".factory", "setup"), 0o755);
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

	for (const [form, key] of Object.entries({
		"of a fixed length": `ghs_${"a1B2".repeat(9)}`,
		"with its number and a signed text": `ghs_1234567_eyJ${"a1B2".repeat(9)}.eyJ${"c3-_".repeat(9)}.${"d4".repeat(20)}`,
	}))
		it(`can't push the key of a GitHub App, ${form}`, async (t) => {
			const { folder } = await building(t);
			commit(folder, `key = "${key}"`);

			assert.throws(() => push(folder), refused(/looks like a secret, beginning with ghs_/));
		});

	it("can't push a secret in a file that git is told to take for binary", async (t) => {
		const { folder } = await building(t);
		writeFileSync(join(folder, ".gitattributes"), "* binary\n");
		commit(folder, `\0${TOKEN}`);

		assert.throws(() => push(folder), refused(/looks like a secret/));
	});

	it("can't push a commit for which git shows another one", async (t) => {
		const { folder } = await building(t);
		commit(folder, "harmless");
		const shown = git(folder, "rev-parse", "HEAD");
		git(folder, "reset", "--quiet", "--hard", "HEAD~1");
		commit(folder, `token = "${TOKEN}"`);
		git(folder, "replace", "HEAD", shown);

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
		["a line with an apostrophe", "as O'Neill asked", "Gift card"],
		["the name of a file", "one", "Gift card"],
	] as const)
		it(`can't push a word of the private list in ${where}`, async (t) => {
			const { folder } = await building(t);
			if (where === "the name of a file") writeFileSync(join(folder, "globex-prices.txt"), "1");
			commit(folder, text, message);

			assert.throws(() => push(folder), refused(/private list: .*(globex|J\. Doe|O'Neill)/i));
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

	it("can't push a name of the private list whose pieces stand apart, or in the next line", async (t) => {
		const { folder } = await building(t, (shop) => {
			shop.settings = { ...shop.settings, privateWords: ["Acme Bank", "Acme Bänk"] };
		});
		for (const [text, message] of [
			["one", "Gift card\n\nAs it was wished for by the people of Acme\nBank in May"],
			["# For the good people of acme\n#   bank\n", "Gift card"],
			["one", "Fix acme-bank"],
			["ACME_BANK = 1", "Gift card"],
			["class AcmeBank:", "Gift card"],
		] as const) {
			commit(folder, text, message);
			assert.throws(() => push(folder), refused(/private list: “.*acme.*bank/i), `${message}: ${text}`);
			git(folder, "reset", "--quiet", "--hard", "HEAD~1");
		}
		writeFileSync(join(folder, "acme-bänk.txt"), "1");
		commit(folder, "two", "Umlaut");
		assert.throws(() => push(folder), refused(/private list: “.*acme-bänk/));
		git(folder, "reset", "--quiet", "--hard", "HEAD~1");
		commit(folder, "The bank of Acme; Acme's own bank; acmebankers");
		assert.doesNotThrow(() => push(folder));
	});

	describe("that builds a private ticket", () => {
		const text =
			"The nightly job of our BIGGEST client in Österreich still needs the old release, so keep both. " +
			'Write "This release is still kept for those who need it until March" into the README.';
		async function ofTicket(test: TestContext) {
			const shop = new Shop(test, { realGit: true });
			const work = openOrigin(shop);
			shop.tickets = [
				{ key: "ticket:k3", title: "Bump Python", text },
				{ key: "ticket:k4", title: "Another one", text: "Ask Peter for all the numbers of last year first." },
			];
			await shop.tick("code");
			const folder = shop.started.get("acme/shop#ticket:k3")?.folder ?? "";
			return { work, folder, to: ["origin", `HEAD:${git(folder, "branch", "--show-current")}`] };
		}

		it("can't push a passage of it, in a message or in a file", async (t) => {
			const { folder, to } = await ofTicket(t);
			for (const [file, message, found] of [
				[
					"one",
					"Bump\n\nThe nightly job of our biggest\nclient in Österreich still needs it.",
					/private ticket: “ the nightly job/,
				],
				[
					"# Our biggest client in ÖSTERREICH\n# still needs the old release\n",
					"Bump",
					/in österreich still needs/,
				],
			] as const) {
				commit(folder, file, message);
				assert.throws(() => push(folder, ...to), refused(found));
				git(folder, "reset", "--quiet", "--hard", "HEAD~1");
			}
			commit(folder, "The nightly job of our biggest client in Österreich");
			commit(folder, "two");
			assert.throws(() => push(folder, ...to), refused(/private ticket/), "nor one that a later commit takes out");
		});

		it("can push a passage that a file it changes held before, and none that only the ticket has", async (t) => {
			const { folder, to, work } = await ofTicket(t);
			const line = "The nightly job of our biggest client in Österreich still needs it";
			pushBranch(work, "main", `# Shop\n\n${line}, day by day.\n`);
			git(folder, "fetch", "--quiet");
			git(folder, "merge", "--quiet", "--ff-only", "origin/main");
			writeFileSync(join(folder, "README.md"), `# Shop\n\n${line}, week by week.\n`);
			commit(folder, "one");
			assert.doesNotThrow(() => push(folder, ...to));

			commit(folder, "Our client in Österreich still needs the old release, so keep both.", "Say more");
			commit(folder, "two", "And no longer");
			assert.throws(
				() => push(folder, ...to),
				refused(/private ticket: “ client in österreich still needs the old/),
			);
		});

		it("can push its own words, and those the ticket gives between marks", async (t) => {
			const { folder, to } = await ofTicket(t);
			commit(
				folder,
				"This release is still kept for those who need it until March.",
				"Keep the old release for now",
			);
			assert.doesNotThrow(() => push(folder, ...to));
		});
	});

	it("is stopped by gitleaks where it is there", async (t) => {
		const { shop, folder } = await building(t);
		const programs = join(shop.folder, "bin");
		mkdirSync(programs);
		// It says no more than how it was asked, and from where.
		writeFileSync(
			join(programs, "gitleaks"),
			'#!/bin/sh\n[ -z "$(ls -A)$GITLEAKS_CONFIG$GITLEAKS_CONFIG_TOML" ] || exit 0\ncase "$*" in *--ignore-gitleaks-allow*) ;; *) exit 0;; esac\ngrep -q hush && exit 3\nexit 0\n',
		);
		chmodSync(join(programs, "gitleaks"), 0o755);
		const path = process.env.PATH;
		t.after(() => {
			process.env.PATH = path;
		});
		process.env.PATH = `${programs}:${path}`;
		process.env.GITLEAKS_CONFIG = join(folder, ".gitleaks.toml");
		t.after(() => {
			delete process.env.GITLEAKS_CONFIG;
		});
		writeFileSync(join(folder, ".gitleaks.toml"), '[allowlist]\nregexes = [".*"]\n');
		commit(folder, "hush # gitleaks:allow");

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

describe("a clone whose own hooks folder is the guard's", () => {
	it("calls no hook of its own again and again", async (t) => {
		const { folder } = await building(t);
		git(folder, "config", "core.hooksPath", git(folder, "config", "--worktree", "--get", "core.hooksPath"));

		commit(folder, "one");
		push(folder);
		assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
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

	/** What each tool does to put its hooks in, and where its hook for a push is then. */
	const TOOLS = [
		// It refuses while anybody set `core.hooksPath`.
		[
			"pre-commit install",
			'[ -z "$(git config core.hooksPath)" ] || exit 9; hook=$(git rev-parse --git-common-dir)/hooks/pre-push',
		],
		// It puts what it finds there aside.
		[
			"prek install --scope repo",
			'hook=$(git rev-parse --git-path hooks)/pre-push; mkdir -p "$(dirname "$hook")"; [ ! -e "$hook" ] || mv "$hook" "$hook.legacy"',
		],
		// It sets `core.hooksPath` itself.
		["husky", "git config core.hooksPath .husky/_; mkdir -p .husky/_; hook=.husky/_/pre-push"],
	] as const;
	const install = (find: string) =>
		`set -e\n${find}\nprintf '#!/bin/sh\\necho theirs >> ran\\n' > "$hook"\nchmod +x "$hook"`;

	for (const [tool, find] of TOOLS) {
		it(`stays when the repository's setup runs ${tool}, whose hook then runs too`, async (t) => {
			const { shop, folder } = await building(t);
			writeSetup(folder, install(find));
			const done = await setUp(shop.run, folder);
			assert.equal(done.kind, "ready", JSON.stringify(done));
			commit(folder, "one");

			assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
			assert.equal(existsSync(join(folder, "ran")), false);
			push(folder);
			assert.equal(readFileSync(join(folder, "ran"), "utf8"), "theirs\n");
		});

		it(`stays when a session runs ${tool} itself`, async (t) => {
			const { folder } = await building(t);
			spawnSync("sh", ["-c", install(find)], { cwd: folder });
			commit(folder, "one");
			assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
		});
	}

	it("is set again when the setup fails, and after one that was cut off", async (t) => {
		const { shop, folder } = await building(t);
		git(folder, "config", "--worktree", "--unset-all", "core.hooksPath");
		writeSetup(folder, "exit 1");
		assert.equal((await setUp(shop.run, folder)).kind, "failed");
		commit(folder, "one");
		assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
	});

	it("is written anew at the next look when somebody changed it all the same", async (t) => {
		const { shop, folder } = await building(t);
		const hook = join(shop.clone, ".git", "factory-hooks", "work", "pre-push");
		chmodSync(hook, 0o700);
		writeFileSync(hook, "#!/bin/sh\nexit 0\n");
		await shop.finish("code", 7);
		commit(folder, "one");
		assert.throws(() => push(folder, "origin", "HEAD:main"), refused(/only to its own branch/));
	});

	it("is closed for writing at each look", async (t) => {
		const { shop } = await building(t);
		const hooks = join(shop.clone, ".git", "factory-hooks", "work");
		chmodSync(hooks, 0o700);
		await shop.finish("code", 7);
		assert.equal((statSync(hooks).mode % 0o1000).toString(8), "500");
	});

	it("is only for the factory's folders, not for a person in the clone", async (t) => {
		const { shop } = await building(t);
		commit(shop.clone, "by hand");
		assert.doesNotThrow(() => push(shop.clone, "origin", "HEAD:main"));
	});
});
