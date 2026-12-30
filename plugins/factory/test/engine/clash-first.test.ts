// A piece that no longer merges into the default branch is repaired before anybody reads it, not after.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { Trouble } from "../../engine/trouble.ts";
import { OurShop } from "./our-shop.ts";
import { git, openOrigin, pushBranch, workFolder } from "./played-git.ts";
import { BUILT, FOUND, PASSED, PublicShop } from "./public-shop.ts";
import { kinds, PASS, placeOf, Shop, startOf } from "./shop.ts";

const NOTE =
	/It conflicts with what goes before it, in src\/cart\.py\. .*`git reset --hard f{40}`, then `git cherry-pick [0-9a-f]{40}`/;

/** #7 was built, and no longer merges into the default branch. */
async function clashing(shop: PublicShop): Promise<PublicShop> {
	await shop.build();
	shop.clashing = [7];
	return shop;
}

/** #7 passes its review, and a second agent is to look. */
async function passesOnce(shop: PublicShop): Promise<TickOutput> {
	shop.items = shop.items.map((item) => ({ ...item, sensitive: ["src/pay/voucher.py"] }));
	return shop.finish("review", 7, PASSED);
}

async function assertSentBack(shop: PublicShop, output: TickOutput): Promise<void> {
	assert.deepEqual([kinds(output), shop.item(7).state], [[], "findings"]);
	const { task, facts } = startOf(await shop.tick("ship"));
	assert.equal(task, "ship");
	assert.match(JSON.stringify(facts.findings), NOTE);
}

for (const [where, Of] of [
	["private", OurShop],
	["public", PublicShop],
] as const)
	describe(`a piece that clashes with the default branch of a ${where} repository`, () => {
		it("goes to be repaired instead of its review", async (t) => {
			const shop = await clashing(new Of(t));
			await assertSentBack(shop, await shop.tick("review"));
		});

		it("goes to be repaired instead of its second look", async (t) => {
			const shop = new Of(t);
			await shop.build();
			await shop.tick("review");
			// The default branch moved during the review.
			shop.clashing = [7];
			await assertSentBack(shop, await passesOnce(shop));
		});

		it("is read as ever where it doesn't clash, the commit that was handed in", async (t) => {
			const shop = new Of(t);
			await shop.build();
			const { commit } = shop.item(7).unsent!;

			const { task, head } = startOf(await shop.tick("review"));

			assert.deepEqual([task, head, shop.tried], ["review", commit, [[7]]]);
			assert.deepEqual([shop.item(7).unsent?.found, shop.item(7).conflictAt], [[], null]);
		});

		it("keeps a finding that its repair only answered, for the review after the clash to judge", async (t) => {
			const shop = new Of(t);
			await shop.build();
			await shop.tick("review");
			await shop.finish("review", 7, FOUND);
			await shop.tick("ship");
			await shop.finish("ship", 7, { answers: [{ thread: "here-1", text: "Not changed: it is on purpose." }] });
			// The default branch moved before the next review.
			shop.clashing = [7];
			await shop.tick("review");

			const repair = startOf(await shop.tick("ship"));
			assert.match(JSON.stringify(repair.facts.findings), NOTE);
			assert.doesNotMatch(JSON.stringify(repair.facts.findings), /An empty cart/);
			assert.deepEqual([shop.item(7).repairs, shop.item(7).conflictRepairs], [1, 1]);
			shop.written = "two";
			await shop.finish("ship", 7, { answers: [{ thread: "here-2", text: "Merged." }] });
			shop.clashing = [];

			const { facts } = startOf(await shop.tick("review"));
			assert.match(JSON.stringify(facts.findings), /An empty cart.*Not changed: it is on purpose.*Merged\./);
		});
	});

describe("a piece that clashes before its review", () => {
	it("is repaired seven times without stepping aside, and counts only among the ten", async (t) => {
		const shop = await clashing(new OurShop(t));
		const asked: string[] = [];
		for (const round of [1, 2, 3, 4, 5, 6, 7]) {
			asked.push(...kinds(await shop.tick("review")));
			assert.deepEqual([shop.item(7).state, shop.item(7).unsent?.found.length], ["findings", 1]);
			startOf(await shop.tick("ship"));
			shop.written = `round ${round}`;
			await shop.finish("ship", 7, { answers: [] });
		}

		const { state, rounds, repairs, conflictRepairs } = shop.item(7);
		assert.deepEqual([state, rounds, repairs, conflictRepairs, asked], ["built", 0, 0, 7, []]);
	});

	it("counts as a repair while a finding of the review is open beside it, and that finding stays", async (t) => {
		const shop = new OurShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, FOUND);
		await shop.tick("ship");
		shop.written = "two";
		await shop.finish("ship", 7, { answers: [] });
		shop.clashing = [7];

		await shop.tick("review");

		assert.equal(shop.item(7).unsent?.found.length, 2);
		startOf(await shop.tick("ship"));
		assert.deepEqual([shop.item(7).repairs, shop.item(7).conflictRepairs], [2, 0]);
	});

	it("isn't looked for while the default branch is red", async (t) => {
		const shop = await clashing(new OurShop(t));
		shop.setMain("FAILURE");

		const { task } = startOf(await shop.tick("review"));

		assert.deepEqual([task, shop.item(7).state, shop.tried], ["review", "reviewing", []]);
	});

	it("is held against it once for all pieces of a look", async (t) => {
		const shop = new OurShop(t);
		await shop.build();
		shop.addIssue({ number: 8, title: "Round the total" });
		await shop.tick("code");
		await shop.finish("code", 8, { ...BUILT, title: "Round the total" });
		shop.clashing = [8];

		const output = await shop.tick("review");

		assert.deepEqual(shop.tried, [[7, 8]]);
		assert.deepEqual([startOf(output).key, kinds(output)], ["acme/shop#7", ["start"]]);
		assert.equal(shop.item(8).state, "findings");
	});

	it("starts no review where the look fails, and steps aside", async (t) => {
		const shop = new OurShop(t);
		await shop.build();
		shop.hands = {
			...shop.hands!,
			clashesWithBase: async () => {
				throw new Trouble("git said: the disk is full");
			},
		};

		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(7).state, "aside");
		assert.match(shop.item(7).note, /^git said: the disk is full/);
	});

	it("isn't looked for in a pull request, which GitHub tells of itself, also one repaired here", async (t) => {
		const shop = new PublicShop(t);
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, FOUND);
		await shop.tick("ship");
		shop.written = "two";
		await shop.finish("ship", 12, { answers: [] });

		assert.equal(startOf(await shop.tick("review")).task, "review");
		assert.deepEqual([shop.item(12).unsent === null, shop.tried], [false, []]);
	});
});

/** #12 is on its way with a commit that is still to be reviewed, and #8 is finished and waits. */
async function waiting(test: TestContext): Promise<OurShop> {
	const shop = new OurShop(test);
	// Or the open one would have stood too long to be waited for.
	shop.minutesATick = 1;
	await shop.passes(7, "Add a gift card");
	await shop.passes(8, "Round the total");
	shop.push(shop.newest, "3".repeat(40));
	shop.setChecks(shop.newest, "PENDING");
	await shop.tick("review");
	assert.deepEqual([shop.item(12).state, shop.item(8).state], ["reviewing", "ready"]);
	return shop;
}

describe("a finished piece that waits in a private repository", () => {
	it("is repaired at once where it clashes, while the one before it is still to be reviewed", async (t) => {
		const shop = await waiting(t);
		shop.clashing = [8];

		await shop.tick("ship");

		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["findings", 1]);
		assert.equal(startOf(await shop.tick("ship")).task, "ship");
		assert.deepEqual([shop.item(8).repairs, shop.item(8).conflictRepairs], [0, 1]);
	});

	it("isn't held against the default branch once that one passed its review, also while it asks to merge", async (t) => {
		const shop = await waiting(t);
		await shop.finish("review", 12, PASS);
		const before = shop.tried.length;
		shop.clashing = [8];

		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(8).state], ["ready", "ready"]);
		shop.setChecks(shop.newest, "SUCCESS");
		await shop.tick("ship");
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, shop.item(8).state], ["asked-to-merge", "ready"]);
		assert.equal(shop.tried.length, before);
	});
});

it("finds the clash with real git, and its repair has the two commands that make it fit", async (t) => {
	const shop = new Shop(t, { realGit: true });
	const work = openOrigin(shop);
	// The factory goes by GitHub's address, which here leads to the folder.
	writeFileSync(
		join(shop.folder, "gitconfig"),
		`[url "${shop.origin}"]\n\tinsteadOf = https://github.com/acme/shop\n`,
	);
	shop.addIssue();
	await shop.tick("code");
	const folder = placeOf(shop, workFolder("factory/7-add-a-gift-card"));
	writeFileSync(join(folder, "README.md"), "# Gift cards\n");
	git(folder, "commit", "--quiet", "-am", "Gift cards");
	await shop.finish("code", 7, BUILT);
	const newest = pushBranch(work, "main", "# A new shop\n");
	const own = shop.item(7).unsent!.commit!;

	const output = await shop.tick("review");

	assert.deepEqual([kinds(output), shop.item(7).state], [[], "findings"]);
	const { facts } = startOf(await shop.tick("ship"));
	const said = JSON.stringify(facts.findings);
	assert.ok(said.includes(`\`git reset --hard ${newest}\`, then \`git cherry-pick ${own}\``), said);
	assert.equal(git(shop.clone, "rev-parse", "refs/factory/line/factory/7-add-a-gift-card"), newest);
	git(folder, "reset", "--quiet", "--hard", newest);
	assert.throws(() => git(folder, "cherry-pick", own));
	writeFileSync(join(folder, "README.md"), "# A new shop with gift cards\n");
	git(folder, "add", "README.md");
	git(folder, "-c", "core.editor=true", "cherry-pick", "--continue");
	await shop.finish("ship", 7, { answers: [] });

	const { task, head } = startOf(await shop.tick("review"));
	assert.deepEqual([task, git(shop.clone, "diff", "--name-only", newest, head!)], ["review", "README.md"]);
});

it("keeps a finding that was only answered, also where the commit of that repair is held back", async (t) => {
	const shop = new PublicShop(t);
	await shop.build();
	await shop.tick("review");
	await shop.finish("review", 7, FOUND);
	await shop.tick("ship");
	shop.no = { kind: "refused", why: "It holds the word “Initech”." };
	shop.written = "two";
	await shop.finish("ship", 7, { answers: [{ thread: "here-1", text: "Not changed: it is on purpose." }] });
	shop.no = null;
	shop.written = "three";
	await shop.tick("ship");
	await shop.finish("ship", 7, { answers: [] });

	const { facts } = startOf(await shop.tick("review"));
	assert.match(JSON.stringify(facts.findings), /An empty cart.*Not changed: it is on purpose.*Initech/);
});
