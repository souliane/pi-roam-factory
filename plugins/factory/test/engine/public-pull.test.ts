// A public repository's pull request that came of what was read here: what goes over to it, and how it is repaired.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { OurShop } from "./our-shop.ts";
import { by, HEAD_1, HEAD_2, OUTSIDER } from "./played-github.ts";
import { FOUND, PASSED, PublicShop } from "./public-shop.ts";
import { CHANGES, startOf } from "./shop.ts";

describe("what its review found goes over to its pull request", () => {
	/** #7 with a deleted test, reviewed with a reason for that and something for the owner alone. */
	async function reviewed(shop: PublicShop) {
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.build();
		await shop.tick("review");
		shop.items = shop.items.map((item) =>
			item.key === "acme/shop#7" ? { ...item, weakened: ["It deletes the tests in test/cart.py."] } : item,
		);
		await shop.finish("review", 7, { ...PASSED, weakened: [{ id: 1, reason: "They tested what is gone." }] });
	}

	it("so a weaker check is asked about, and not merged by itself", async (t) => {
		const shop = new PublicShop(t);
		await reviewed(shop);
		await shop.tick("review");
		const { actions } = await shop.tick("ship");

		assert.equal(shop.item(12).state, "asked-to-merge");
		const card = actions.find(({ type }) => type === "ask");
		assert.match(
			card?.type === "ask" ? card.text : "",
			/It touches its own checks.*\n- It deletes the tests in test\/cart\.py\. The review: They tested what is gone\.$/,
		);
	});

	it("also where Shipping sees the pull request first", async (t) => {
		const shop = new PublicShop(t);
		await reviewed(shop);
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, shop.item(12).weakened.length], ["asked-to-merge", 1]);
	});

	it("so what was told to the owner alone stands on the card, and nowhere else", async (t) => {
		const shop = new PublicShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.build();
		await shop.tick("review");
		const secret = { text: "The log keeps addresses for a year.", blocking: false, private: true };
		await shop.finish("review", 7, { ...PASSED, findings: [secret] });
		const { actions } = await shop.tick("ship");

		const card = actions.find(({ type }) => type === "ask");
		assert.match(card?.type === "ask" ? card.text : "", /Told only to you: The log keeps addresses for a year\./);
		assert.doesNotMatch(shop.public, /addresses/);
	});
});

describe("a pull request that is on GitHub already", () => {
	/** #12, sent and red on GitHub; a repair of it was handed in. */
	async function repaired(shop: PublicShop) {
		const pull = shop.addPull();
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		shop.written = "repaired";
		await shop.finish("ship", 12, { answers: [{ thread: null, text: "The total is rounded now." }] });
		return pull;
	}

	it("gets a repair only after that was read here, with its answers", async (t) => {
		const shop = new PublicShop(t);
		const pull = await repaired(shop);
		assert.deepEqual([shop.item(12).state, shop.item(12).rounds, shop.writes], ["built", 1, []]);

		const { head, facts } = startOf(await shop.tick("review"));
		assert.match(JSON.stringify(facts.answers), /The total is rounded now/);
		await shop.finish("review", 12, PASSED);
		assert.deepEqual([shop.sent, pull.headRefOid], [[head], head]);
		assert.match(shop.public, /The total is rounded now/);
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "asked-to-merge");
	});

	it("gets the answer to a comment on a line in that comment's thread, once its repair was read", async (t) => {
		const shop = new PublicShop(t);
		const pull = shop.addPull();
		shop.comment(pull, "dana", "Round it, please.");
		await shop.tick("review");
		await shop.finish("review", 12, FOUND);
		const { facts } = startOf(await shop.tick("ship"));
		assert.match(JSON.stringify(facts.findings), /Round it, please/);
		shop.written = "repaired";
		await shop.finish("ship", 12, { answers: [{ thread: "talk", text: "It is rounded now." }] });
		assert.doesNotMatch(shop.public, /It is rounded now/);

		const again = startOf(await shop.tick("review"));
		assert.match(JSON.stringify(again.facts.findings), /It is rounded now/);
		await shop.finish("review", 12, PASSED);
		assert.match(shop.public, /It is rounded now/);
	});

	it("gets its answers after a stop between the push and them, once each, and nobody reads it again", async (t) => {
		const shop = new PublicShop(t);
		const pull = await repaired(shop);
		const { head } = startOf(await shop.tick("review"));
		shop.refusals = { "issues/12/comments": { stderr: "gh: Bad Gateway (HTTP 502)" } };
		await assert.rejects(shop.finish("review", 12, PASSED), { retry: true });
		assert.deepEqual([pull.headRefOid, shop.item(12).state, pull.comments.nodes.length], [head, "reviewing", 0]);

		shop.refusals = {};
		const { steps } = await shop.finish("review", 12, PASSED);
		assert.deepEqual([shop.item(12).unsent, shop.item(12).sent, pull.comments.nodes.length], [null, head, 1]);
		assert.ok(steps.every(({ when }) => when !== "somebody pushed meanwhile"));
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "asked-to-merge");
	});

	it("counts a round where it still conflicts after a repair that was read here, and main stood still", async (t) => {
		const shop = new PublicShop(t);
		Object.assign(shop.addPull(), { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" });
		await shop.tick("ship");
		shop.written = "repaired";
		await shop.finish("ship", 12, { answers: [] });
		await shop.tick("review");
		await shop.finish("review", 12, PASSED);

		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["fixing", 1]);
	});

	it("is left to whoever pushed meanwhile: nothing goes over their commit", async (t) => {
		const shop = new PublicShop(t);
		const pull = await repaired(shop);
		shop.push(pull, HEAD_2);
		await shop.tick("review");

		assert.deepEqual([shop.item(12).unsent, shop.item(12).head, shop.sent], [null, HEAD_2, []]);
	});

	it("is not taken for changed while GitHub still shows the commit before", async (t) => {
		const shop = new PublicShop(t);
		const pull = await repaired(shop);
		await shop.tick("review");
		await shop.finish("review", 12, PASSED);
		pull.headRefOid = HEAD_1;
		shop.onRemote = shop.sent[0]!;

		await assert.rejects(shop.tick("ship"), /GitHub doesn't show the newest commit of #12 yet/);
	});

	it("is repaired once more where nothing was committed and nothing answered, then steps aside", async (t) => {
		const shop = new PublicShop(t);
		shop.setChecks(shop.addPull(), "FAILURE");
		await shop.tick("ship");
		shop.written = null;
		await shop.finish("ship", 12, { answers: [] });
		assert.deepEqual([shop.item(12).state, shop.item(12).tries], ["findings", 1]);
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers: [] });

		assert.equal(shop.item(12).state, "aside");
	});
});

describe("a pull request whose repair is held here and that stepped aside", () => {
	/** #12, on GitHub with a red check; its repair brought no commit, so it lies aside. */
	async function aside(test: TestContext, { isFoundWanting = false } = {}) {
		const shop = new PublicShop(test);
		const pull = shop.addPull();
		if (isFoundWanting) {
			await shop.tick("review");
			await shop.finish("review", 12, FOUND);
		}
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		shop.written = null;
		await shop.finish("ship", 12, { answers: [] });
		await shop.tick("ship");
		const { state, lacksRepair, unsent } = shop.item(12);
		assert.deepEqual([state, lacksRepair, unsent?.commit], ["aside", true, HEAD_1]);
		return { shop, pull };
	}

	it("is read here as soon as its check is green on the same commit, and then asks to be merged", async (t) => {
		const { shop, pull } = await aside(t);
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(12).resumedAt], ["built", HEAD_1]);

		assert.equal(startOf(await shop.tick("review")).task, "review");
		await shop.finish("review", 12, PASSED);
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.sent], ["asked-to-merge", []]);
	});

	it("waits while its check runs or is red", async (t) => {
		const { shop, pull } = await aside(t);
		for (const state of ["PENDING", "FAILURE"]) {
			shop.setChecks(pull, state);
			await shop.tick("ship");
			assert.equal(shop.item(12).state, "aside", state);
		}
	});

	it("stays there with a finding still open, green check or not", async (t) => {
		const { shop, pull } = await aside(t, { isFoundWanting: true });
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("ship");

		assert.equal(shop.item(12).state, "aside");
	});
});

describe("what stepped aside before it was on GitHub", () => {
	/** #7, built and never sent: every repair of it left a finding open. */
	async function aside(test: TestContext) {
		const shop = new PublicShop(test);
		await shop.build();
		for (let nth = 0; nth < 12 && shop.item(7).state !== "aside"; nth++) {
			await shop.tick("review");
			if (shop.item(7).state === "reviewing") await shop.finish("review", 7, FOUND);
			await shop.tick("ship");
			shop.written = `repair ${nth}`;
			if (shop.item(7).state === "fixing") await shop.finish("ship", 7, { answers: [] });
		}
		assert.deepEqual([shop.item(7).state, shop.item(7).lacksRepair], ["aside", true]);
		return shop;
	}

	it("waits also with nothing left to repair, since it has no checks", async (t) => {
		const shop = await aside(t);
		shop.items = shop.items.map((item) =>
			item.unsent === null ? item : { ...item, unsent: { ...item.unsent, found: [] } },
		);
		await shop.tick("ship");

		assert.equal(shop.item(7).state, "aside");
	});

	it("is no error where somebody's pull request for its issue is open", async (t) => {
		const shop = await aside(t);
		const closes = { number: 7, repository: { nameWithOwner: "acme/shop" } };
		shop.addPull({
			headRefName: "by-hand",
			closingIssuesReferences: { pageInfo: { hasNextPage: false }, nodes: [closes] },
		});
		await shop.tick("review");

		assert.equal(shop.item(7).state, "aside");
	});
});

it("somebody else's pull request keeps its way, with one sentence for a review", async (t) => {
	const shop = new PublicShop(t);
	shop.addPull({ ...by(OUTSIDER), headRefName: "fix", isCrossRepository: true });
	await shop.tick("review");
	await shop.answer("review", 12, "outsider", "Yes, go ahead");
	await shop.finish("review", 12, { ...FOUND, proof: [] });

	assert.equal(shop.item(12).state, "findings");
	assert.match(shop.public, /found something to change\. Whoever runs the factory has the review\./);
	assert.doesNotMatch(shop.public, /empty cart/);
});

it("a pull request that is open in a private repository goes on there: repairs are pushed and reviewed on GitHub", async (t) => {
	const shop = new OurShop(t);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	const { facts } = startOf(await shop.tick("ship"));
	assert.equal(facts.sent_by_factory, undefined);
	shop.push(pull);
	await shop.finish("ship", 12, { answers: [] });

	assert.deepEqual([shop.item(12).state, shop.item(12).unsent, shop.sent], ["found", null, []]);
});
