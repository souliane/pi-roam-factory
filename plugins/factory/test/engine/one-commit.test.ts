// The one commit that goes out for a session's work, with real git: how it is made, what holds it, and what a stop leaves.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { makeCommit, whyNotToSend } from "../../engine/one-commit.ts";
import { type RunProgram, TOOK_TOO_LONG } from "../../engine/run.ts";
import { atThePush, BRANCH, building, commit, RULES, WORDS } from "./one-commit-kit.ts";
import { git, pushBranch } from "./played-git.ts";

/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;
const POINTER = (oid: string) =>
	`version https://git-lfs.github.com/spec/v1\noid sha256:${oid.repeat(64)}\nsize 12345\n`;

const files = (folder: string, commit: string) => git(folder, "ls-tree", "-r", "--name-only", commit).split("\n");

describe("the one commit", () => {
	it("holds what was built, and nothing of the way there", async (t) => {
		const { shop, folder, made } = await building(t);
		commit(folder, { "notes.txt": "for Globex", "gift.py": "one" }, "What Globex asked for");
		git(folder, "rm", "--quiet", "notes.txt");
		commit(folder, { "gift.py": "two" }, "Without the notes");

		const one = await made();

		assert.deepEqual(files(shop, one), ["README.md", "gift.py"]);
		assert.equal(git(shop, "rev-list", "--count", `origin/main..${one}`), "1");
		assert.doesNotMatch(git(shop, "log", "-p", `origin/main..${one}`), /Globex|notes/);
		const by = "Dana <1+dana@users.noreply.github.com> 1772600767 +0000";
		const [tree, main] = [git(folder, "rev-parse", "HEAD^{tree}"), git(shop, "rev-parse", "origin/main")];
		assert.equal(
			git(shop, "cat-file", "commit", one),
			`tree ${tree}\nparent ${main}\nauthor ${by}\ncommitter ${by}\n\nAdd a gift card`,
		);
	});

	it("is the same again for the same work, title and time, and another one else", async (t) => {
		const { folder, made } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();

		assert.equal(await made(), one);
		assert.notEqual(await made(null, { ...WORDS, title: "Add a voucher" }), one);
		assert.notEqual(await made(null, { ...WORDS, at: "2026-03-04T05:06:08Z" }), one);
	});

	it("takes nothing from the settings of the machine", async (t) => {
		const { github, shop, folder, made } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		writeFileSync(
			join(github.folder, "gitconfig"),
			"[user]\n\tname = Kim\n\temail = kim@home.example\n\tsigningKey = none\n[commit]\n\tgpgSign = true\n[i18n]\n\tcommitEncoding = latin1\n",
		);

		assert.equal(await made(), one);
		assert.doesNotMatch(git(shop, "cat-file", "commit", one), /kim|gpgsig|encoding/i);
	});

	it("is one line, by a name that can't break it", async (t) => {
		const { shop, folder, made } = await building(t);
		commit(folder, { "gift.py": "one" });

		const one = await made(null, {
			...WORDS,
			title: " Add a gift card\n\nCo-authored-by: Kim\t",
			author: { ...WORDS.author, name: "Dana <x>\nparent" },
		});

		assert.equal(git(shop, "log", "-1", "--format=%an|%B", one), "Dana xparent|Add a gift card Co-authored-by: Kim");
	});

	it("isn't made when GitHub has all of it", async (t) => {
		const { folder, make, made, send } = await building(t);
		assert.deepEqual(await make(), { kind: "nothing" });
		git(folder, "commit", "--quiet", "--allow-empty", "-m", "Nothing");
		assert.deepEqual(await make(), { kind: "nothing" });

		commit(folder, { "gift.py": "one" });
		const one = await made();
		await send(one);
		assert.deepEqual(await make(one), { kind: "nothing" });
	});

	it("goes on from the one that was sent before", async (t) => {
		const { shop, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		await send(one);
		commit(folder, { "gift.py": "two" }, "Repair, as Globex said");
		commit(folder, { "gift.py": "three" });

		const two = await made(one, { ...WORDS, title: "Say what is left on it" });

		assert.equal(git(shop, "log", "--format=%P|%s", "-1", two), `${one}|Say what is left on it`);
		assert.deepEqual(await send(two, one), { kind: "sent" });
		assert.equal(onGitHub(), two);
	});

	it("says that main was merged, so that main's files aren't its own and the conflict is gone", async (t) => {
		const { work, shop, folder, made, look, send } = await building(t);
		commit(folder, { "README.md": "# Gift shop\n" });
		const one = await made();
		await send(one);
		const main = commit(work, { "README.md": "# Our shop\n", ".github/workflows/test.yml": "on: push\n" });
		git(work, "push", "--quiet", "origin", "HEAD:main");
		git(folder, "fetch", "--quiet", "origin");
		git(folder, "merge", "--quiet", "--strategy-option=ours", "-m", "Merge Globex", "origin/main");

		const two = await made(one);

		assert.equal(git(shop, "log", "-1", "--format=%P", two), `${one} ${main}`);
		assert.equal(git(shop, "diff", "--name-only", `origin/main...${two}`), "README.md");
		assert.equal(await look(two, RULES.words, one), null, "the workflow is main's");
		assert.deepEqual(await send(two, one), { kind: "sent" });
	});

	it("isn't made without what somebody else pushed to the branch, fetched or not", async (t) => {
		const { work, folder, make } = await building(t);
		commit(folder, { "gift.py": "one" });
		const theirs = pushBranch(work, BRANCH, "by Kim");

		assert.deepEqual(await make(theirs), { kind: "behind" });
		git(folder, "fetch", "--quiet", "origin");
		assert.deepEqual(await make(theirs), { kind: "behind" });
	});

	it("that git can't write is an error in its words", async (t) => {
		const { github, place, folder } = await building(t);
		commit(folder, { "gift.py": "one" });
		const full: RunProgram = async (program) =>
			program.args.includes("hash-object") ? { code: 128, stdout: "", stderr: "disk full\n" } : github.run(program);

		await assert.rejects(
			makeCommit(full, place, { branch: BRANCH, base: "main", before: null, former: null }, WORDS),
			{
				name: "Trouble",
				message: "git could not write the commit: disk full",
			},
		);
	});
});

describe("the look at it", () => {
	for (const [what, change, why] of [
		[
			"a private word in a file",
			{ "gift.py": "# for globex" },
			/^it holds a word of the private list: “Globex”\. Take it out\.$/,
		],
		["a private word in the name of an empty file", { "globex/__init__.py": "" }, /private list/],
		[
			"a secret",
			{ "gift.py": `token = "${TOKEN}"` },
			/^it holds what looks like a secret, beginning with ghp_a1\. Take it out\.$/,
		],
		[
			"a private passage",
			{ "gift.py": "# The nightly job of our biggest\n# client in Vienna" },
			/^it repeats a passage .*“ the nightly job of our biggest client in ”\. Take it out, and say it in your own words\.$/,
		],
	] as const)
		it(`refuses ${what}`, async (t) => {
			const { folder, made, look } = await building(t);
			commit(folder, change);

			const no = await look(await made());

			assert.equal(no?.kind, "refused");
			assert.match(no?.why ?? "", why);
		});

	it("refuses a private word in the title", async (t) => {
		const { folder, made, look } = await building(t);
		commit(folder, { "gift.py": "one" });
		assert.equal((await look(await made(null, { ...WORDS, title: "A card for Globex" })))?.kind, "refused");
	});

	it("lets a file with a private name go", async (t) => {
		const { work, folder, made, look } = await building(t);
		commit(work, { "globex.txt": "prices" });
		git(work, "push", "--quiet", "origin", "HEAD:main");
		git(folder, "fetch", "--quiet", "origin");
		git(folder, "merge", "--quiet", "--ff-only", "origin/main");
		git(folder, "rm", "--quiet", "globex.txt");
		commit(folder, {});

		assert.equal(await look(await made()), null);
	});

	it("leaves to a person what GitHub acts on by itself", async (t) => {
		const { folder, made, look } = await building(t);
		commit(folder, { ".github/workflows/deploy.yml": "on: push\n" });
		assert.deepEqual(await look(await made()), {
			kind: "asks",
			why: "it changes .github/workflows/deploy.yml, which GitHub acts on by itself",
		});
	});

	it("stops at a new or changed file of Git LFS, and not at one that main brought", async (t) => {
		const { work, folder, made, look } = await building(t);
		commit(folder, { "gift.py": "one" });
		commit(work, { "film.mp4": POINTER("a"), "README.md": "# Films\n" });
		git(work, "push", "--quiet", "origin", "HEAD:main");
		git(folder, "fetch", "--quiet", "origin");
		git(folder, "merge", "--quiet", "-m", "Merge", "origin/main");
		assert.equal(await look(await made()), null);

		commit(folder, { "film.mp4": POINTER("b") });
		assert.deepEqual(await look(await made()), {
			kind: "never",
			why: "film.mp4 is kept with Git LFS. The factory can't send such a file: push it by hand.",
		});
	});

	it("that can't be done is no yes", async (t) => {
		const { github, folder, made, look, place } = await building(t);
		await assert.rejects(look("1".repeat(40)), { name: "Trouble", message: /bad object 1+$/ });

		commit(folder, { "gift.py": "for Globex" });
		const what = { branch: BRANCH, base: "main", before: "1".repeat(40), commit: await made() };
		await assert.rejects(whyNotToSend(github.run, place, what, RULES), {
			name: "Trouble",
			message: /^The commit could not be looked through: fatal: bad object 1+ its commits could not be read\.$/,
			retry: true,
		});
	});
});

describe("sending it", () => {
	it("brings exactly it to GitHub, and leaves nothing that would count as unsaved or behind", async (t) => {
		const { github, shop, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		commit(folder, { "gift.py": "two" });
		writeFileSync(join(folder, "gift.py"), "not committed");
		const one = await made();
		git(shop, "tag", "--annotate", "-m", "mine", "v1", one);
		writeFileSync(
			join(github.folder, "gitconfig"),
			"[push]\n\tfollowTags = true\n\trecurseSubmodules = on-demand\n\tdefault = matching\n",
		);

		assert.deepEqual(await send(one), { kind: "sent" });

		assert.equal(onGitHub(), one);
		assert.equal(git(github.origin, "for-each-ref", "--format=%(refname)", "refs/tags"), "");
		assert.equal(git(folder, "rev-parse", "HEAD"), one);
		assert.equal(git(folder, "status", "--porcelain"), "M gift.py", "what wasn't committed is still there");
		assert.equal(git(shop, "rev-list", "--count", BRANCH, "--not", "--remotes=origin"), "0");
		git(folder, "stash", "--quiet");
		git(folder, "merge", "--quiet", "--ff-only", `origin/${BRANCH}`);
	});

	it("does only the rest after a stop, and nothing the next time", async (t) => {
		const { github, shop, folder, made, send } = await building(t);
		const tip = commit(folder, { "gift.py": "one" });
		const one = await made();
		git(shop, "push", "--quiet", "origin", `${one}:refs/heads/${BRANCH}`);
		assert.equal(git(folder, "rev-parse", "HEAD"), tip);
		const noPush = atThePush(github.run, () => assert.fail("it pushed again"));

		assert.deepEqual(await send(one, null, { run: noPush }), { kind: "sent" });
		assert.equal(git(folder, "rev-parse", "HEAD"), one);
		assert.deepEqual(await send(one, null, { run: noPush }), { kind: "sent" });
	});

	it("leaves the branch where work went on, and one that is gone", async (t) => {
		const { shop, folder, made, send } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		const later = commit(folder, { "gift.py": "two" });

		assert.deepEqual(await send(one), { kind: "sent" });
		assert.equal(git(folder, "rev-parse", "HEAD"), later);

		git(shop, "worktree", "remove", "--force", folder);
		git(shop, "branch", "--quiet", "-D", BRANCH);
		assert.deepEqual(await send(one), { kind: "sent" });
		assert.equal(git(shop, "for-each-ref", `refs/heads/${BRANCH}`), "");
	});

	it("never goes over what somebody pushed since it was made, though the caller knows of that", async (t) => {
		const { work, shop, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		const theirs = pushBranch(work, BRANCH, "by Kim");
		assert.deepEqual(await send(one, theirs), { kind: "moved" }, "not fetched yet");
		git(shop, "fetch", "--quiet", "origin");
		assert.deepEqual(await send(one, theirs), { kind: "moved" });
		assert.equal(onGitHub(), theirs);
	});

	it("never goes over what somebody else pushed, before it or in that very moment", async (t) => {
		const { github, work, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		let theirs = "";
		const meanwhile = atThePush(github.run, (push) => {
			theirs = pushBranch(work, BRANCH, "by Kim");
			return push();
		});

		assert.deepEqual(await send(one, null, { run: meanwhile }), { kind: "moved" });
		assert.equal(onGitHub(), theirs);
		assert.deepEqual(await send(one), { kind: "moved" });
		git(work, "push", "--quiet", "origin", `:${BRANCH}`);
		assert.deepEqual(await send(one, theirs), { kind: "moved" }, "deleted there");
		assert.equal(onGitHub(), "");
	});

	it("doesn't bring back a branch that somebody deleted", async (t) => {
		const { work, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		await send(one);
		commit(folder, { "gift.py": "two" });
		const two = await made(one);
		git(work, "push", "--quiet", "origin", `:${BRANCH}`);

		assert.deepEqual(await send(two, one), { kind: "moved" });
		assert.equal(onGitHub(), "");
	});

	it("looks once more: what is private stays here, whoever said yes", async (t) => {
		const { folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "for Globex", ".github/a.yml": "1" });
		const one = await made();

		for (const isAllowed of [false, true])
			assert.equal((await send(one, null, { rules: { ...RULES, isAllowed } })).kind, "refused");
		assert.equal(onGitHub(), "");
	});

	it("sends what GitHub acts on only after a yes", async (t) => {
		const { folder, made, send, onGitHub } = await building(t);
		commit(folder, { ".github/workflows/deploy.yml": "on: push\n" });
		const one = await made();

		assert.equal((await send(one)).kind, "asks");
		assert.equal(onGitHub(), "");
		assert.deepEqual(await send(one, null, { rules: { ...RULES, isAllowed: true } }), { kind: "sent" });
		assert.equal(onGitHub(), one);
	});

	it("never brings other commits along, such as those that main no longer has", async (t) => {
		const { work, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		git(work, "commit", "--quiet", "--amend", "-m", "Another beginning");
		git(work, "push", "--quiet", "--force", "origin", "HEAD:main");

		await assert.rejects(send(one), {
			name: "Trouble",
			message: `${one.slice(0, 7)} would bring other commits along that nobody reviewed.`,
			isOurs: true,
		});
		assert.equal(onGitHub(), "");
	});

	it("goes by what GitHub has afterwards, whatever the push said", async (t) => {
		const { github, folder, made, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made();

		const unheard = atThePush(github.run, async () => ({ code: 0, stdout: "", stderr: "" }));
		await assert.rejects(send(one, null, { run: unheard }), {
			name: "Trouble",
			message: `GitHub doesn't show the new commit of ${BRANCH} yet.`,
			retry: true,
		});
		const broken = atThePush(github.run, () => Promise.reject(new TypeError("a fault of ours")));
		await assert.rejects(send(one, null, { run: broken }), { name: "TypeError" });

		const late = atThePush(github.run, async (push) => ({ ...(await push()), code: TOOK_TOO_LONG }));
		assert.deepEqual(await send(one, null, { run: late }), { kind: "sent" });
		assert.equal(onGitHub(), one);
	});

	it("says why GitHub refused it", async (t) => {
		const { github, folder, made, send } = await building(t);
		commit(folder, { "gift.py": "one" });
		const hook = join(github.origin, "hooks", "pre-receive");
		mkdirSync(dirname(hook), { recursive: true });
		writeFileSync(hook, "#!/bin/sh\necho 'GH013: Repository rule violations found' >&2\nexit 1\n");
		chmodSync(hook, 0o755);

		await assert.rejects(send(await made()), { name: "Trouble", message: /GH013: Repository rule violations/ });
	});
});
