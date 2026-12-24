// A tick with real git: the folders its sessions work in.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { git, openOrigin, pushBranch, workFolder } from "./played-git.ts";
import { by, HEAD_1, OUTSIDER } from "./played-github.ts";
import { kinds, placeOf, Shop } from "./shop.ts";

const BRANCH = "factory/7-add-a-gift-card";
const FOLDER = workFolder("factory/7-add-a-gift-card");

describe("a tick with real git", () => {
	it("clones what is missing and starts the session in a folder of its own", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		shop.addIssue();

		const [start] = (await shop.tick("code")).actions;

		assert.ok(start?.type === "start");
		assert.equal(start.folder, placeOf(shop, FOLDER));
		assert.equal(git(start.folder, "branch", "--show-current"), start.branch);
	});

	it("tries a pull request again that GitHub doesn't hand out yet", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		shop.addPull({ headRefOid: HEAD_1 });

		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).state, "found");
		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).state, "aside");
	});

	it("waits for a repair that GitHub doesn't show yet", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const pull = shop.addPull({ headRefOid: pushBranch(work, BRANCH, "one") });
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		pushBranch(work, BRANCH, "two");

		await assert.rejects(shop.finish("ship", 12), { name: "Trouble", retry: true });
		assert.equal(shop.item(12).state, "fixing");
	});

	it("is not stopped by a folder that isn't its own, and leaves it", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		shop.addIssue();
		await shop.tick("code");
		const pull = shop.addPull({ isDraft: true, headRefName: "voucher" });
		await shop.tick("review");
		pull.ended = "closed";
		mkdirSync(placeOf(shop, "review-12"));

		for (let i = 0; i < 9; i++) await shop.tick("review");

		assert.ok(existsSync(placeOf(shop, "review-12")));
	});

	it("shows a stranger's change to its reviewer as a file beside the folder, and takes it away with it", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const headRefOid = pushBranch(work, "voucher", "one\ntwo");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		const pull = shop.addPull({ ...by(OUTSIDER), headRefName: "voucher", headRefOid });
		await shop.tick("review");

		const [start] = (await shop.answer("review", 12, "outsider", "Yes, go ahead")).actions;

		assert.ok(start?.type === "start");
		assert.equal(start.facts.diff, `${start.folder}.diff`);
		assert.match(readFileSync(`${start.folder}.diff`, "utf8"), /\n-# Shop\n\+one\n\+two\n/);

		pull.ended = "closed";
		await shop.finish("review", 12);
		await shop.tick("review");
		assert.equal(existsSync(`${start.folder}.diff`), false);
	});

	it("starts no review of a stranger's change that changes nothing", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.addPull({ ...by(OUTSIDER), headRefOid: git(work, "rev-parse", "HEAD") });
		await shop.tick("review");

		assert.deepEqual(kinds(await shop.answer("review", 12, "outsider", "Yes, go ahead")), []);
		assert.equal(shop.item(12).whyAside, "#12 changes nothing against main, so there is nothing to review.");
	});

	it("shows our own change with git alone", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const headRefOid = pushBranch(work, BRANCH, "one");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.addPull({ headRefOid });

		const [start] = (await shop.tick("review")).actions;

		assert.ok(start?.type === "start" && !("diff" in start.facts));
		assert.equal(existsSync(`${start.folder}.diff`), false);
	});

	it("fails as a whole when the folder is a clone of another repository", async (t) => {
		const shop = new Shop(t, { realGit: true });
		mkdirSync(shop.clone);
		git(shop.clone, "init", "--quiet");
		git(shop.clone, "remote", "add", "origin", "https://github.com/acme/garden.git");
		shop.addIssue();

		await assert.rejects(shop.tick("code"), {
			name: "Trouble",
			message: /clone of .*acme\/garden.*not of acme\/shop/,
		});
		assert.deepEqual(shop.items, []);
	});
});
