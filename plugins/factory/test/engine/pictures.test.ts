// A change that people see is looked at, and the pictures go onto its pull request. Real git, played GitHub.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { PAGE_SCRIPT } from "../../engine/page-script.generated.ts";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { by, OUTSIDER, type PlayedPull } from "./played-github.ts";
import { kinds, PASS, placeOf, Shop } from "./shop.ts";

const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);
const CART = { page: "/cart", what: "The total with a voucher" };
const SEEN = [
	{ ...CART, width: 1280, before: "shots/wide-before.png", after: "shots/wide.png" },
	{ ...CART, width: 390, before: "shots/phone-before.png", after: "shots/phone.png" },
];

type Reviewing = { readonly shop: Shop; readonly pull: PlayedPull; readonly folder: string };

/** #12 changes a page, its review is at work and has taken its pictures. */
async function reviewing(test: TestContext, change: Partial<PlayedPull> = {}): Promise<Reviewing> {
	const shop = new Shop(test, { realGit: true });
	const work = openOrigin(shop);
	const headRefOid = pushBranch(work, "factory/7-add-a-gift-card", "one");
	git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
	const pull = shop.addPull({ headRefOid, ...change });
	shop.files.set(12, [{ filename: "templates/cart.html", status: "modified", patch: "@@ -1 +1 @@\n+a" }]);
	await shop.tick("review");
	const folder = placeOf(shop, "review-12");
	mkdirSync(join(folder, "shots"));
	for (const { before, after } of SEEN) for (const path of [before, after]) writeFileSync(join(folder, path), PNG);
	return { shop, pull, folder };
}

const bodyOf = (shop: Shop) => shop.reviews.get(12)?.at(-1)?.body ?? "";

describe("a change that people see", () => {
	it("needs a look before it passes, or a reason why nothing visible changed", async (t) => {
		const { shop } = await reviewing(t);
		assert.deepEqual(shop.started.get("acme/shop#12")?.facts.visible, ["templates/cart.html"]);

		assert.deepEqual(kinds(await shop.finish("review", 12, PASS)), ["start"]);
		await shop.finish("review", 12, { ...PASS, not_seen: "Only a comment changed." });
		assert.equal(shop.item(12).state, "ready");
	});

	it("comes with a script for its pages, gone with the review, and what it found new stands in the review", async (t) => {
		const { shop, pull, folder } = await reviewing(t);
		const script = String(shop.started.get("acme/shop#12")?.facts.page_check);
		assert.equal(readFileSync(script, "utf8"), PAGE_SCRIPT);
		assert.equal(script.startsWith(`${folder}/`), false);

		const page_faults = [{ page: "/cart", width: 390, rule: "label", count: 1, at: ["form > input.code"] }];
		await shop.finish("review", 12, { ...PASS, seen: SEEN, page_faults });
		assert.equal(shop.item(12).state, "ready");
		assert.match(
			bodyOf(shop),
			/Worth a look, holds nothing up:\n\n- A field has no label: 1 more than before on `\/cart`, 390 wide\..*`form > input\.code`/,
		);

		pull.ended = "merged";
		await shop.tick("ship");
		assert.equal(existsSync(script), false);
	});

	it("shows its pictures side by side in a comment on the pull request, and says in the review what was seen", async (t) => {
		const { shop, pull, folder } = await reviewing(t);
		const browser_tests = [{ test: "e2e/cart.spec.ts", passed: true }];
		await shop.finish("review", 12, { ...PASS, seen: SEEN, browser_tests });

		const [comment, ...others] = pull.comments.nodes;
		assert.deepEqual(others, []);
		const head = new RegExp(pull.headRefOid.slice(0, 7), "g");
		t.assert.snapshot(comment?.body.replace(head, "HEAD").split("\n"));
		assert.deepEqual(
			shop.uploaded,
			SEEN.flatMap(({ before, after }) => [join(folder, before), join(folder, after)]),
		);
		assert.match(
			bodyOf(shop),
			/What was looked at:\n\n- `\/cart`, 1280 wide[\s\S]*Browser tests: `e2e\/cart\.spec\.ts` passed\./,
		);
	});

	it("shows them once, also when the plugin stopped before it stored the answer", async (t) => {
		const { shop, pull } = await reviewing(t);
		const before = shop.items;
		await shop.finish("review", 12, { ...PASS, seen: SEEN });
		shop.items = before;
		await shop.finish("review", 12, { ...PASS, seen: SEEN });

		assert.equal(pull.comments.nodes.length, 1);
		assert.equal(shop.item(12).state, "ready");
	});

	it("is reviewed all the same when GitHub takes no pictures, and a warning says so", async (t) => {
		const { shop } = await reviewing(t);
		shop.refusals = { "pr comment": { stderr: "unknown flag: --attach" } };
		const { warnings } = await shop.finish("review", 12, { ...PASS, seen: SEEN });

		assert.equal(shop.item(12).state, "ready");
		assert.match(String(warnings[0]?.text), /^#12: the pictures of its review are missing: .*unknown flag/);
	});

	it("is told in words where the pictures don't go onto GitHub", async (t) => {
		const { shop } = await reviewing(t);
		shop.settings = { ...shop.settings, picturesOnGitHub: false };
		await shop.finish("review", 12, { ...PASS, seen: SEEN });

		assert.match(bodyOf(shop), /What was looked at:\n\n- `\/cart`, 1280 wide: The total with a voucher/);
		assert.deepEqual(shop.uploaded, []);
	});

	for (const [what, isPrivate, chosen, count] of [
		["a public repository until somebody chose it", false, null, 0],
		["a public repository once somebody chose it", false, true, 1],
		["a private repository", true, null, 1],
	] as const)
		it(`goes onto GitHub as people chose: ${what}`, async (t) => {
			const { shop, pull } = await reviewing(t);
			shop.repository.isPrivate = isPrivate;
			shop.settings = { ...shop.settings, picturesOnGitHub: chosen };
			await shop.finish("review", 12, { ...PASS, seen: SEEN });

			assert.equal(pull.comments.nodes.length, count);
		});

	it("shows none beside a weakness", async (t) => {
		const { shop } = await reviewing(t);
		const findings = [{ text: "Anyone can read it.", blocking: true, private: true }];
		await shop.finish("review", 12, { ...PASS, verdict: "changes", findings, seen: SEEN });

		assert.doesNotMatch(bodyOf(shop), /cart/);
		assert.deepEqual(shop.uploaded, []);
	});

	it("folds the pictures of many pages", async (t) => {
		const { shop, pull } = await reviewing(t);
		const seen = ["/a", "/b", "/c"].map((page) => ({ page, what: "x", width: 390, after: "shots/phone.png" }));
		await shop.finish("review", 12, { ...PASS, seen });

		assert.match(
			String(pull.comments.nodes[0]?.body),
			/<details><summary>3 pages<\/summary>[\s\S]*\(new\)[\s\S]*<\/details>/,
		);
	});

	for (const [what, make] of [
		["a file outside the folder", () => "../../../../work/README.md"],
		[
			"a link that leads out of it",
			(folder: string, shop: Shop) => {
				writeFileSync(join(shop.folder, "secret.png"), PNG);
				symlinkSync(join(shop.folder, "secret.png"), join(folder, "shots", "link.png"));
				return "shots/link.png";
			},
		],
		[
			"a text",
			(folder: string) => {
				writeFileSync(join(folder, "shots", "env.png"), "PASSWORD=1");
				return "shots/env.png";
			},
		],
		["a file that isn't there", () => "shots/none.png"],
	] as const)
		it(`puts no picture on GitHub for ${what}, but the review, and a warning says why`, async (t) => {
			const { shop, folder } = await reviewing(t);
			const seen = [...SEEN, { ...CART, width: 390, after: make(folder, shop) }];

			const { warnings } = await shop.finish("review", 12, { ...PASS, seen });

			assert.equal(shop.item(12).state, "ready");
			assert.match(bodyOf(shop), /nothing to change/);
			assert.match(String(warnings[0]?.text), /^#12: the pictures of its review are missing: /);
			assert.deepEqual(shop.uploaded, []);
		});

	it("needs no look when an outsider made it, since nothing of it is run", async (t) => {
		const fork = { isCrossRepository: true, headRepositoryOwner: { login: OUTSIDER } };
		const shop = new Shop(t);
		shop.addPull({ ...by(OUTSIDER), ...fork });
		shop.files.set(12, [{ filename: "templates/cart.html", status: "modified" }]);
		await shop.tick("review");
		await shop.answer("review", 12, "outsider", "Yes, go ahead");
		assert.equal(shop.started.get("acme/shop#12")?.facts.page_check, undefined);
		await shop.finish("review", 12, { ...PASS, proof: [] });

		assert.equal(shop.item(12).state, "ready");
	});
});
