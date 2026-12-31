// For a while after its target moved, GitHub has no word on whether a pull request fits: what waits for a repair waits on.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { MOST_CONFLICT_REPAIRS, MOST_REPAIRS } from "../../engine/case-repairs.ts";
import type { PlayedPull } from "./played-github.ts";
import { PublicShop } from "./public-shop.ts";
import { PASS, Shop } from "./shop.ts";

const CLASHES = { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" };
const NO_WORD = { mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" };
const WAITS = "GitHub still works out whether it can be merged.";

type Hold = {
	readonly hold: (shop: Shop) => unknown;
	readonly release: (shop: Shop) => unknown;
};

const RED_MAIN: Hold = { hold: (shop) => shop.setMain("FAILURE"), release: () => {} };

/** What keeps an agent away while #12 clashes. Of the last two: it began to wait while main was red, and then this. */
const HOLDS: Readonly<Record<string, Hold>> = {
	"the default branch was red": RED_MAIN,
	"the disk had no room": {
		hold: (shop) => {
			shop.room = { folders: { most: 0, why: "2.0 GB of disk free" } };
		},
		release: (shop) => {
			shop.room = {};
		},
	},
	"no agent was free": {
		hold: async (shop) => {
			for (let number = 20; number < 30; number++)
				shop.setChecks(shop.addPull({ number, headRefName: `factory/${number}-other` }), "FAILURE");
			await shop.tick("ship");
		},
		release: (shop) => {
			shop.room = { working: shop.items.filter(({ state }) => state === "fixing").map(({ key }) => key) };
		},
	},
	"it was on hold": {
		hold: RED_MAIN.hold,
		release: async (shop) => {
			shop.onHold = ["acme/shop#12"];
			await shop.tick("ship");
			shop.onHold = [];
		},
	},
	"Shipping was switched off": {
		hold: RED_MAIN.hold,
		release: async (shop) => {
			shop.loopIsOn = false;
			await shop.tick("ship");
			shop.loopIsOn = true;
		},
	},
};

function set(shop: Shop, counts: object): void {
	shop.items = shop.items.map((item) => (item.number === 12 ? { ...item, ...counts } : item));
}

function counted(shop: Shop): readonly (string | number)[] {
	const { state, repairs, conflictRepairs } = shop.item(12);
	return [state, repairs, conflictRepairs];
}

/** #12 passed its review and then clashed, its repair had to wait, and at the next look GitHub has no word. */
async function noWord(test: TestContext, counts: object, { hold, release }: Hold = RED_MAIN) {
	const shop = new Shop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	set(shop, counts);
	await hold(shop);
	Object.assign(pull, CLASHES);
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "findings");
	await release(shop);
	shop.setMain("SUCCESS", "e".repeat(40));
	Object.assign(pull, NO_WORD);
	await shop.tick("ship");
	return { shop, pull };
}

async function clashes(shop: Shop, pull: PlayedPull): Promise<void> {
	Object.assign(pull, CLASHES);
	await shop.tick("ship");
}

describe("a repair that waits while GitHub has no word on whether it fits", () => {
	for (const [since, held] of Object.entries(HOLDS))
		it(`neither steps aside nor begins after six repairs, where ${since}, and begins with the word`, async (t) => {
			const { shop, pull } = await noWord(t, { repairs: MOST_REPAIRS }, held);
			assert.deepEqual(counted(shop), ["findings", MOST_REPAIRS, 0]);
			assert.equal(shop.item(12).note, WAITS);

			await clashes(shop, pull);

			assert.deepEqual(counted(shop), ["fixing", MOST_REPAIRS, 1]);
		});

	it("is not taken for one of the six", async (t) => {
		const { shop, pull } = await noWord(t, { repairs: MOST_REPAIRS - 1 });
		assert.deepEqual(counted(shop), ["findings", MOST_REPAIRS - 1, 0]);

		await clashes(shop, pull);

		assert.deepEqual(counted(shop), ["fixing", MOST_REPAIRS - 1, 1]);
	});

	it("gives the reason about conflicts where the ten are used up", async (t) => {
		const counts = { repairs: MOST_REPAIRS, conflictRepairs: MOST_CONFLICT_REPAIRS };
		const { shop, pull } = await noWord(t, counts);
		assert.equal(shop.item(12).state, "findings");

		await clashes(shop, pull);

		assert.equal(shop.item(12).state, "aside");
		assert.match(shop.item(12).note, /after 10 repairs of nothing else\./);
	});

	it("does not wait where a check is red, too", async (t) => {
		const { shop, pull } = await noWord(t, { repairs: MOST_REPAIRS });
		shop.setChecks(pull, "FAILURE");

		await shop.tick("ship");

		assert.equal(shop.item(12).state, "aside");
	});

	it("waits also where the repair before left the commit as it was", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		Object.assign(pull, CLASHES);
		await shop.tick("ship");
		// It ends while GitHub has no word, so it counts as done at this commit.
		Object.assign(pull, NO_WORD);
		await shop.finish("ship", 12, { answers: [] });
		shop.setMain("FAILURE");
		Object.assign(pull, CLASHES);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(12).repairedHead], ["findings", pull.headRefOid]);
		shop.setMain("SUCCESS", "e".repeat(40));
		Object.assign(pull, NO_WORD);
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "findings");

		await clashes(shop, pull);

		assert.equal(shop.item(12).state, "fixing");
	});

	it("waits also where that repair is held here", async (t) => {
		const shop = new PublicShop(t);
		const pull = shop.addPull();
		Object.assign(pull, CLASHES);
		await shop.tick("ship");
		shop.written = null;
		await shop.finish("ship", 12, { answers: [] });
		set(shop, { repairs: MOST_REPAIRS });
		Object.assign(pull, NO_WORD);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(12).unsent === null], ["findings", false]);

		await clashes(shop, pull);

		assert.equal(shop.item(12).state, "fixing");
	});
});
