// An issue that GitHub shows as blocked by another one isn't begun while that one is open. A repair that only another piece
// can get green says so, and needs no person.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { OurShop } from "./our-shop.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { blocker, type PlayedBlocker } from "./played-issues.ts";
import { kinds, Shop } from "./shop.ts";

/** #7 with the label, blocked by `blockers`, after one look. */
async function looked(test: TestContext, ...blockers: (PlayedBlocker | null)[]) {
	const shop = new Shop(test);
	const issue = shop.addIssue({ blockedBy: { nodes: blockers } });
	const output = await shop.tick("code");
	return { shop, issue, output };
}

describe("an issue that is blocked on GitHub", () => {
	it("isn't begun, says which it waits for, and begins by itself once that one is closed", async (t) => {
		const eight = blocker(8);
		const { shop, output } = await looked(t, eight);
		assert.deepEqual([kinds(output), shop.item(7).state, shop.item(7).note], [[], "found", "Waits for #8."]);

		// GitHub says no more of one that was closed without a merge.
		eight.state = "CLOSED";

		assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	});

	it("waits for the other where one of two is closed", async (t) => {
		const [eight, nine] = [blocker(8), blocker(9, "acme/bakery")];
		const { shop } = await looked(t, eight, nine);
		assert.equal(shop.item(7).note, "Waits for #8, acme/bakery#9.");

		eight.state = "CLOSED";

		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.equal(shop.item(7).note, "Waits for acme/bakery#9.");
	});

	it("is begun where the sign-in can't read the blocker", async (t) => {
		const { output } = await looked(t, null);

		assert.deepEqual(kinds(output), ["start"]);
	});

	it("still waits for one that can be read, beside one that can't", async (t) => {
		const { shop, output } = await looked(t, null, blocker(8));

		assert.deepEqual([kinds(output), shop.item(7).note], [[], "Waits for #8."]);
	});

	it("and the one that blocks it in turn both wait, and each says for which", async (t) => {
		const shop = new Shop(t);
		shop.addIssue({ blockedBy: { nodes: [blocker(8)] } });
		shop.addIssue({ number: 8, blockedBy: { nodes: [blocker(7)] } });

		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.deepEqual([shop.item(7).note, shop.item(8).note], ["Waits for #8.", "Waits for #7."]);
	});

	it("of a stranger asks nobody until it is free", async (t) => {
		const shop = new Shop(t);
		const eight = blocker(8);
		shop.addIssue({ ...by(OUTSIDER, "Sell it."), blockedBy: { nodes: [eight] } });
		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.deepEqual([shop.item(7).state, shop.item(7).note], ["found", "Waits for #8."]);

		eight.state = "CLOSED";

		assert.deepEqual(kinds(await shop.tick("code")), ["ask"]);
	});

	it("isn't begun by “Do this first”", async (t) => {
		const shop = new Shop(t);
		shop.addIssue({ blockedBy: { nodes: [blocker(8)] } });
		shop.first = ["acme/shop#7"];

		assert.deepEqual(kinds(await shop.tick("code")), []);
	});

	it("goes on being built when the mark is set meanwhile, and is not begun again while it holds", async (t) => {
		const { shop, issue } = await looked(t);
		issue.blockedBy.nodes = [blocker(8)];
		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.equal(shop.item(7).state, "building");

		assert.deepEqual(kinds(await shop.finish("code", 7)), [], "no second try while it is blocked");
		assert.deepEqual([shop.item(7).state, shop.item(7).note], ["found", "Waits for #8."]);
	});

	it("is held by GitHub's field alone, not by a word of its text", async (t) => {
		const shop = new Shop(t);
		shop.addIssue({ body: "Do this after #8. It is blocked by #8." });
		shop.addIssue({ number: 8, labels: [] });

		assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	});
});

describe("a repair that only another piece can get green", () => {
	it("lets that one go out at once, steps aside without a question, and is taken up again after its merge", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		const first = shop.newest;
		shop.setChecks(first, "FAILURE");
		const outputs: TickOutput[] = [await shop.tick("ship")];
		shop.setChecks(shop.newest, "PENDING");
		const answers = [{ thread: null, text: "Only #8 makes it green." }];
		outputs.push(await shop.finish("ship", 12, { answers }));
		assert.deepEqual([shop.item(12).state, shop.item(8).state, shop.sent.length], ["fixing", "proposed", 2]);
		outputs.push(await shop.finish("ship", 12, { answers }));
		assert.deepEqual([shop.item(12).state, shop.item(8).state, shop.sent.length], ["aside", "proposed", 2]);

		shop.setChecks(shop.newest, "SUCCESS");
		await shop.tick("review");
		shop.newest.ended = "merged";
		shop.setMain("SUCCESS");
		outputs.push(await shop.tick("ship"));

		assert.equal(shop.item(8).state, "merged");
		assert.deepEqual([shop.item(12).state, shop.started.get("acme/shop#12")?.task], ["fixing", "ship"]);
		assert.ok(!outputs.flatMap(kinds).includes("ask"));
	});
});
