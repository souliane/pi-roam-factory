// A finished piece that isn't on GitHub yet and clashes with what goes before it: what that counts as.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { MOST_REPAIRS } from "../../engine/case-repairs.ts";
import type { TickOutput } from "../../engine/shapes.ts";
import { OurShop } from "./our-shop.ts";
import { FOUND, PASSED } from "./public-shop.ts";
import { kinds, PASS } from "./shop.ts";

const BEFORE_IT = ["the default branch", "the open pull request"] as const;
const REASON =
	"It clashed again and again with what others merged or what goes before it, after 10 repairs of nothing else.";
const FINDING = { id: "here-1", text: "An empty cart costs €-5.00.", file: "src/cart.py", line: 12, answer: null };
const TOKEN = `ghp_${"a1B2".repeat(9)}`;

/** #8 passed its review, and is sent back since it doesn't fit onto what goes before it. */
async function clashed(test: TestContext, before: (typeof BEFORE_IT)[number] = "the default branch"): Promise<OurShop> {
	const shop = new OurShop(test);
	// Or the open one would have stood too long to be waited for.
	shop.minutesATick = 1;
	if (before === "the open pull request") await shop.passes(7, "Add a gift card");
	shop.conflicting = [8];
	await shop.passes(8, "Round the total");
	assert.equal(shop.item(8).state, "findings");
	return shop;
}

/** Its repair brings `written`, or with the same text no new commit, and its review comes. */
async function repair(shop: OurShop, written: string, review: object = PASS, answers: readonly object[] = []) {
	shop.written = written;
	await shop.finish("ship", 8, { answers });
	await shop.tick("review");
	await shop.finish("review", 8, { ...review });
}

async function begin(shop: OurShop): Promise<TickOutput> {
	const output = await shop.tick("ship");
	assert.deepEqual([kinds(output), shop.item(8).state], [["start"], "fixing"]);
	return output;
}

/** Passed once more, it clashes once more. */
async function clashAgain(shop: OurShop): Promise<void> {
	assert.equal(shop.item(8).state, "ready");
	await shop.tick("ship");
	assert.equal(shop.item(8).state, "findings");
}

/** Ten clashes, each repaired and passed, and then the eleventh. */
async function clashedElevenTimes(shop: OurShop): Promise<void> {
	for (let round = 1; round <= 10; round++) {
		await begin(shop);
		await repair(shop, `clash ${round}`);
		await clashAgain(shop);
	}
}

function counted(shop: OurShop): readonly number[] {
	const { rounds, repairs, conflictRepairs } = shop.item(8);
	return [rounds, repairs, conflictRepairs];
}

function setItem(shop: OurShop, change: (item: OurShop["items"][number]) => object): void {
	shop.items = shop.items.map((item) => (item.number === 8 ? { ...item, ...change(item) } : item));
}

describe("a finished piece that clashes with what goes before it", () => {
	it("is repaired seven times without stepping aside, whatever it clashes with", async (t) => {
		const shop = await clashed(t);
		for (const round of [1, 2, 3, 4]) {
			await begin(shop);
			await repair(shop, `default ${round}`);
			await clashAgain(shop);
		}
		await begin(shop);
		// Another one goes out meanwhile, so from here on it clashes with that pull request.
		await shop.passes(7, "Add a gift card");
		await repair(shop, "open 1");
		for (const round of [2, 3]) {
			await clashAgain(shop);
			assert.equal(shop.open, "factory/7-add-a-gift-card");
			await begin(shop);
			await repair(shop, `open ${round}`);
		}

		assert.deepEqual([shop.item(8).state, ...counted(shop)], ["ready", 0, 0, 7]);
	});

	for (const before of BEFORE_IT)
		it(`steps aside at the eleventh clash with ${before}, says why, and no card comes yet`, async (t) => {
			const shop = await clashed(t, before);
			await clashedElevenTimes(shop);
			assert.equal(shop.open, before === "the default branch" ? null : "factory/7-add-a-gift-card");

			assert.deepEqual(kinds(await shop.tick("ship")), []);

			assert.deepEqual([shop.item(8).state, ...counted(shop)], ["aside", 0, 0, 10]);
			assert.equal(shop.item(8).whyAside, REASON);
			assert.ok(shop.item(8).note.startsWith(`${REASON} Tried again by itself`));
		});

	it("is tried again as all that stepped aside, then asked about with that reason, and a yes counts anew", async (t) => {
		const shop = await clashed(t);
		await clashedElevenTimes(shop);
		await shop.tick("ship");
		for (const round of [1, 2, 3]) {
			shop.minutesATick = 6 * 60;
			await begin(shop);
			shop.minutesATick = 1;
			assert.deepEqual(counted(shop), [0, 0, 10], "still a repair for nothing but a clash");
			await repair(shop, `again ${round}`);
			await clashAgain(shop);
			assert.deepEqual(kinds(await shop.tick("ship")), [], "no card yet");
			assert.equal(shop.item(8).state, "aside");
		}

		const [card] = (await shop.tick("ship")).actions;

		assert.ok(card?.type === "ask" && card.text.includes(REASON));
		await shop.answer("ship", 8, "stuck", "Try again");
		assert.deepEqual([shop.item(8).state, ...counted(shop)], ["fixing", 0, 0, 1]);
	});

	it("gets one more try after its ten where a person wants it first", async (t) => {
		const shop = await clashed(t);
		await clashedElevenTimes(shop);
		await shop.tick("ship");
		shop.first = ["acme/shop#8"];

		await begin(shop);

		assert.deepEqual(counted(shop), [0, 0, 10]);
	});

	it("is repaired for a clash also after six other repairs", async (t) => {
		const shop = await clashed(t);
		setItem(shop, () => ({ repairs: MOST_REPAIRS }));

		await begin(shop);
		await repair(shop, "default 1");

		assert.deepEqual([shop.item(8).state, ...counted(shop)], ["ready", 0, MOST_REPAIRS, 1]);
	});

	it("counts no repair but one of the ten where its repair brings nothing, and the next one neither", async (t) => {
		const shop = await clashed(t);
		await begin(shop);

		await shop.finish("ship", 8, { answers: [] });

		if (shop.item(8).state === "findings") await shop.tick("ship");
		assert.deepEqual([shop.item(8).state, ...counted(shop)], ["fixing", 0, 0, 2]);
	});

	it("steps aside after two repairs in a row that bring nothing, long before its ten", async (t) => {
		const shop = await clashed(t);
		let sessions = 0;
		let output = await shop.tick("ship");
		while (kinds(output).includes("start")) {
			sessions += 1;
			output = await shop.finish("ship", 8, { answers: [] });
			if (shop.item(8).state === "findings") output = await shop.tick("ship");
		}

		assert.deepEqual([sessions, shop.item(8).state, ...counted(shop)], [2, "aside", 0, 0, 2]);
		assert.equal(shop.item(8).whyAside, "2 sessions ended without a commit.");
	});

	it("counts as a repair and a round while a finding of the review is open", async (t) => {
		const shop = new OurShop(t);
		shop.loopsOn = ["code", "review"];
		await shop.passes(8, "Round the total");
		setItem(shop, ({ unsent }) => ({ unsent: { ...unsent!, found: [FINDING] } }));
		shop.conflicting = [8];
		await shop.tick("ship");

		await begin(shop);
		assert.deepEqual(counted(shop), [0, 1, 0]);
		await shop.finish("ship", 8, { answers: [] });

		assert.equal(shop.item(8).rounds, 1);
	});

	it("counts the next repair again where the review finds something after its repair", async (t) => {
		const shop = await clashed(t);
		await begin(shop);
		await repair(shop, "both", FOUND);
		assert.equal(shop.item(8).state, "findings");

		await begin(shop);
		assert.deepEqual(counted(shop), [0, 1, 1]);
		await shop.finish("ship", 8, { answers: [] });

		assert.equal(shop.item(8).rounds, 1);
	});

	it("goes on as a clash where its repair only answered, passed and clashes again", async (t) => {
		const shop = await clashed(t);
		await begin(shop);
		await repair(shop, "one", PASS, [{ thread: "here-1", text: "It fits by now." }]);
		await clashAgain(shop);

		await begin(shop);

		assert.deepEqual(counted(shop), [0, 0, 2]);
	});

	const ONLY_ANSWERED: Readonly<Record<string, (shop: OurShop) => Promise<void>>> = {
		"the review finds something": (shop) => repair(shop, "one", FOUND, [{ thread: "here-1", text: "It fits." }]),
		"its answer must not go onto GitHub": async (shop) => {
			await shop.finish("ship", 8, { answers: [{ thread: null, text: `Signed in with ${TOKEN}.` }] });
		},
	};
	for (const [then, end] of Object.entries(ONLY_ANSWERED))
		it(`is no clash any more where ${then}, though the commit is the same`, async (t) => {
			const shop = await clashed(t);
			await begin(shop);
			await end(shop);

			// Its repair brought only an answer, so it steps aside as ever.
			assert.deepEqual(kinds(await shop.tick("ship")), []);
			assert.equal(shop.item(8).state, "aside");
			shop.minutesATick = 6 * 60;
			await begin(shop);

			assert.deepEqual(counted(shop), [0, 1, 1]);
		});

	it("is no clash any more where it can never be sent, so the repair after a yes counts", async (t) => {
		const shop = await clashed(t);
		await begin(shop);
		shop.no = { kind: "never", why: "It changes what only a person may." };
		await shop.finish("ship", 8, { answers: [] });
		assert.equal(shop.item(8).state, "stuck");

		shop.no = null;
		await shop.answer("ship", 8, "stuck", "Try again");

		assert.deepEqual([shop.item(8).state, ...counted(shop)], ["fixing", 0, 1, 0]);
	});

	it("goes back as a clash where nothing is made of its repair, ten times and no more", async (t) => {
		const shop = await clashed(t);
		const { commit } = shop.item(8).unsent!;
		shop.isUnfit = true;
		const told: string[] = [];
		for (let round = 1; round <= 10; round++) {
			told.push(JSON.stringify((await begin(shop)).actions));
			await shop.finish("ship", 8, { answers: [] });
			assert.deepEqual([shop.item(8).state, shop.item(8).unsent?.commit], ["findings", commit]);
		}
		assert.match(told.at(-1)!, /none of its own.*git cherry-pick /);

		assert.deepEqual(kinds(await shop.tick("ship")), []);

		assert.deepEqual([shop.item(8).state, ...counted(shop), shop.sent], ["aside", 0, 0, 10, []]);
		assert.equal(shop.item(8).whyAside, REASON);
	});

	it("keeps a finding open where nothing is made of the repair for it, and is repaired again", async (t) => {
		const shop = await clashed(t);
		await begin(shop);
		await repair(shop, "both", FOUND);
		await begin(shop);
		shop.isUnfit = true;

		await shop.finish("ship", 8, { answers: [{ thread: "here-1", text: "Mended." }] });

		const said = JSON.stringify((await begin(shop)).actions);
		assert.match(said, /An empty cart.*git reset --hard f{40}/);
		assert.doesNotMatch(said, /Mended/);
	});

	it("is only a clash after a review whose remark holds nothing up", async (t) => {
		const shop = new OurShop(t);
		shop.loopsOn = ["code", "review"];
		shop.addIssue({ number: 8, title: "Round the total" });
		await shop.tick("code");
		await shop.finish("code", 8, { kind: "pull request", title: "Round the total", text: "To whole cents." });
		await shop.tick("review");
		const remark = { file: "src/cart.py", text: "“total” would be a clearer name.", blocking: false };
		await shop.finish("review", 8, { ...PASSED, findings: [remark] });
		shop.conflicting = [8];
		await shop.tick("ship");

		await begin(shop);

		assert.deepEqual(counted(shop), [0, 0, 1]);
	});

	it("isn't taken for a clash while it has no commit", async (t) => {
		const shop = await clashed(t);
		setItem(shop, ({ unsent }) => ({ unsent: { ...unsent!, commit: null }, conflictAt: null, head: null }));

		await begin(shop);

		assert.deepEqual(counted(shop), [0, 1, 0]);
	});
});
