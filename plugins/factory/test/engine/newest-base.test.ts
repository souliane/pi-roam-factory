// A pull request that lacks nothing but the newest commits of its target gets them from GitHub, without an agent.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { by, COLLEAGUE, HEAD_1, HEAD_2, type PlayedPull } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const RANGE = `compare/main...${HEAD_1}`;
const UP = "repos/acme/shop/pulls/12/update-branch";

/** #12, whose check is red, and which lacks so many commits of main. */
function red(test: TestContext, lacks: number, change: Partial<PlayedPull> = {}) {
	const shop = new Shop(test);
	const pull = shop.addPull(change);
	shop.setChecks(pull, "FAILURE");
	shop.rest[RANGE] = { behind_by: lacks };
	shop.rest["pulls/12/update-branch"] = {};
	const asked = () => shop.writes.filter(({ path }) => path === UP);
	return { shop, pull, asked };
}

describe("a pull request that lacks only the newest commits of its target", () => {
	it("gets them from GitHub before anybody repairs its red check, for exactly the commit that was seen", async (t) => {
		const { shop, asked } = red(t, 2);

		const { actions, log } = await shop.tick("ship");

		assert.deepEqual(actions, []);
		assert.deepEqual(asked(), [{ path: UP, expected_head_sha: HEAD_1 }]);
		assert.deepEqual(log.slice(-1), ["#12: GitHub merges what is new on main into it."]);
		assert.deepEqual([shop.item(12).state, shop.item(12).rounds], ["findings", 0]);
		assert.equal(shop.item(12).note, "GitHub merges what is new on main into it.");
	});

	it("gets them where the repository wants it up to date, too", async (t) => {
		const { shop, pull, asked } = red(t, 1, { mergeable: "MERGEABLE", mergeStateStatus: "BEHIND" });
		shop.setChecks(pull, "SUCCESS");

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [[], 1]);
	});

	it("is repaired by an agent where it has them already: then the check is its own fault", async (t) => {
		const { shop, asked } = red(t, 0);

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [["start"], 0]);
	});

	it("is repaired by an agent where GitHub can't merge them", async (t) => {
		const { shop } = red(t, 2);
		delete shop.rest["pulls/12/update-branch"];
		shop.refusals = { "12/update-branch": { stderr: "gh: merge conflict between base and head (HTTP 422)" } };

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});
});

/** GitHub did it: #12 has a new commit, whose checks end so. */
function done(shop: Shop, pull: PlayedPull, head: string, state: "FAILURE" | "SUCCESS" | "PENDING") {
	shop.push(pull, head);
	shop.setChecks(pull, state);
	shop.rest[`compare/main...${head}`] = { behind_by: 2 };
}

describe("what GitHub merged into it", () => {
	it("is waited for, and an agent goes on where nothing came of it", async (t) => {
		const { shop } = red(t, 2);
		shop.minutesATick = 1;
		await shop.tick("ship");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		shop.minutesATick = 10;
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("is no fresh start, and a check that is red again is its own fault, however often main moves on", async (t) => {
		const { shop, pull, asked } = red(t, 2);
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "FAILURE");

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [["start"], 1]);
	});

	it("comes once also where a review passed while the checks still ran", async (t) => {
		const { shop, pull, asked } = red(t, 2);
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "PENDING");
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [["start"], 1]);
	});

	it("comes as often as needed where nothing is red: no agent could do more", async (t) => {
		const { shop, pull, asked } = red(t, 1, { mergeable: "MERGEABLE", mergeStateStatus: "BEHIND" });
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "SUCCESS");
		shop.rest["pulls/12/update-branch"] = {};

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [[], 2]);
	});
});

describe("what lacks them but is left as it is", () => {
	for (const [what, card, answer] of [
		["was left on the card that says it is stuck", "stuck", "Leave it"],
		["was not to be merged", "merge", "Not now"],
	] as const)
		it(`${what}: a new commit would lift that no`, async (t) => {
			const { shop, pull, asked } = red(t, 2);
			shop.setChecks(pull, "SUCCESS");
			await shop.tick("review");
			await shop.finish("review", 12, card === "merge" ? PASS : null, card === "merge" ? {} : { ended: "stopped" });
			if (card === "merge") await shop.tick("ship");
			await shop.answer("ship", 12, card, answer);
			shop.setChecks(pull, "FAILURE");
			await shop.tick("ship");

			assert.deepEqual([shop.item(12).state, asked().length], ["declined", 0]);
		});

	it("waits for an answer about an agent that a person stopped", async (t) => {
		const { shop, pull, asked } = red(t, 2);
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("review");
		await shop.finish("review", 12, null, { ended: "stopped" });
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, asked().length], ["stuck", 0]);
	});

	it("has a finding to repair as well: the agent takes both in one go", async (t) => {
		const { shop, pull, asked } = red(t, 2);
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [["start"], 0]);
	});

	it("is an update: a person's yes holds for its commit", async (t) => {
		const { shop, asked } = red(t, 2, {
			author: { __typename: "Bot", login: "dependabot" },
			headRefName: "dependabot/npm_and_yarn/left-pad-2",
		});
		await shop.tick("ship");

		const after = await shop.answer("ship", 12, "outsider", "Yes, go ahead");

		assert.deepEqual([kinds(after), asked().length], [["start"], 0]);
	});

	it("is somebody else's", async (t) => {
		const { shop, asked } = red(t, 2, { ...by(COLLEAGUE), headRefName: "kim/gift" });

		assert.deepEqual([kinds(await shop.tick("ship")), asked().length], [[], 0]);
	});

	for (const [what, change] of [
		["its check is red", {}],
		["it conflicts", { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" }],
	] as const)
		it(`starts no agent while its target is red, where ${what}, and goes on once that is mended`, async (t) => {
			const { shop, asked } = red(t, 2, change);
			shop.setMain("FAILURE");
			await shop.tick("code");
			for (const _ of [1, 2, 3]) assert.deepEqual(kinds(await shop.tick("ship")), []);
			assert.deepEqual([shop.item(12).state, shop.item(12).note], ["findings", "Waits until main is green again."]);
			assert.equal(asked().length, 0);

			shop.setMain("SUCCESS", "c".repeat(40));
			await shop.tick("code");
			const isBrought = what === "its check is red";
			assert.deepEqual([kinds(await shop.tick("ship")), asked().length], isBrought ? [[], 1] : [["start"], 0]);
		});

	it("is repaired for a finding of its own, also while its target is red", async (t) => {
		const { shop, pull } = red(t, 2);
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		shop.setMain("FAILURE");
		await shop.tick("code");

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("is on hold", async (t) => {
		const { shop, asked } = red(t, 2);
		shop.onHold = ["acme/shop#12"];
		await shop.tick("ship");

		assert.equal(asked().length, 0);
	});
});
