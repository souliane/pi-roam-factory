// A pull request that lacks nothing but the newest commits of its target gets them from GitHub, without an agent.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { QUEUED, suites } from "./played-checks.ts";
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

/** GitHub did it: #12 has a new commit, whose checks end so; `null`: it has none yet. */
function done(shop: Shop, pull: PlayedPull, head: string, state: "FAILURE" | "SUCCESS" | "PENDING" | null) {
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
		shop.minutesATick = 60;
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

/** The jobs of the sessions that a tick starts. */
function begun({ actions }: TickOutput) {
	return actions.flatMap((action) => (action.type === "start" ? [action.task] : []));
}

/** #12 was red, GitHub merged main into it, and the review loop saw that commit, with its checks so. */
async function mergedAfterRed(test: TestContext, state: "PENDING" | "SUCCESS" | null) {
	const found = red(test, 2);
	found.shop.minutesATick = 1;
	await found.shop.tick("ship");
	done(found.shop, found.pull, HEAD_2, state);
	assert.deepEqual(begun(await found.shop.tick("review")), state === "SUCCESS" ? ["review"] : []);
	return found;
}

const WAITS = "Waits until its checks are done.";
const HEAD_3 = "3".repeat(40);

/** An agent or a person pushed to #12, and the checks of that run. */
function pushed(shop: Shop, pull: PlayedPull) {
	shop.push(pull, HEAD_3);
	shop.setChecks(pull, "PENDING");
}

/** main moved on, and the repository wants #12 up to date: GitHub merges it in once more, and the checks are so. */
async function mergedAgain(shop: Shop, pull: PlayedPull, state: "PENDING" | null) {
	Object.assign(pull, { mergeable: "MERGEABLE", mergeStateStatus: "BEHIND" });
	await shop.tick("ship");
	done(shop, pull, HEAD_3, state);
	pull.mergeStateStatus = "CLEAN";
}

describe("what GitHub merged into a red one", () => {
	it("is reviewed only once its checks are done, and the Board says why", async (t) => {
		const { shop, pull } = await mergedAfterRed(t, "PENDING");
		shop.first = ["acme/shop#12"];
		for (const loop of ["ship", "review"] as const) assert.deepEqual(begun(await shop.tick(loop)), []);
		assert.deepEqual([shop.item(12).state, shop.item(12).note], ["found", WAITS]);

		shop.setChecks(pull, "SUCCESS");
		assert.deepEqual(begun(await shop.tick("review")), ["review"]);
		await shop.finish("review", 12, PASS);
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
	});

	it("isn't merged where its checks turn green and the review finds something", async (t) => {
		const { shop } = await mergedAfterRed(t, "SUCCESS");
		await shop.finish("review", 12, CHANGES);

		assert.deepEqual(begun(await shop.tick("ship")), ["ship"]);
		assert.equal(shop.writes.filter(({ path }) => path === "repos/acme/shop/pulls/12/merge").length, 0);
	});

	for (const state of ["PENDING", null] as const)
		it(`goes to be repaired at once, unreviewed, where a check is red again after ${state ?? "none"}`, async (t) => {
			const { shop, pull, asked } = await mergedAfterRed(t, state);
			assert.equal(shop.item(12).note, WAITS);
			shop.setChecks(pull, "FAILURE");

			assert.deepEqual(begun(await shop.tick("review")), []);
			assert.deepEqual([begun(await shop.tick("ship")), asked().length], [["ship"], 1]);
		});

	for (const [what, state] of [
		["don't end", "PENDING"],
		["never begin", null],
	] as const)
		it(`is reviewed after an hour all the same where its checks ${what}`, async (t) => {
			const { shop } = await mergedAfterRed(t, state);
			shop.minutesATick = 59;
			assert.deepEqual(begun(await shop.tick("review")), []);
			shop.minutesATick = 1;

			assert.deepEqual(begun(await shop.tick("review")), ["review"]);
		});

	for (const state of ["PENDING", null] as const)
		it(`waits on, an hour from the newest commit, where it is merged into again after ${state ?? "none"}`, async (t) => {
			const { shop, pull, asked } = await mergedAfterRed(t, state);
			shop.minutesATick = 50;
			await mergedAgain(shop, pull, state);
			shop.minutesATick = 1;
			assert.deepEqual(begun(await shop.tick("review")), []);
			assert.deepEqual([asked().length, shop.item(12).note], [2, WAITS]);
			shop.minutesATick = 59;
			assert.deepEqual(begun(await shop.tick("review")), []);
			shop.minutesATick = 1;

			assert.deepEqual(begun(await shop.tick("review")), ["review"]);
		});

	it("waits no second hour once its review began", async (t) => {
		const { shop } = await mergedAfterRed(t, "PENDING");
		shop.minutesATick = 60;
		await shop.tick("review");
		shop.minutesATick = 1;

		assert.deepEqual(begun(await shop.finish("review", 12)), ["review"]);
	});

	it("is looked at again soon where a glance may not show that its checks ended", async (t) => {
		const { shop, pull } = red(t, 2);
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "SUCCESS");
		for (const { commit } of pull.commits.nodes) commit.checkSuites = suites(QUEUED);

		const output = await shop.tick("review");

		assert.deepEqual([begun(output), output.endsUnseen], [[], true]);
	});

	it("is repaired at once for a person's words", async (t) => {
		const { shop, pull } = red(t, 2);
		shop.setChecks(pull, "SUCCESS");
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "PENDING");
		await shop.tick("ship");
		assert.equal(shop.item(12).note, WAITS);

		const words = { key: "acme/shop#12", card: "merge", answer: "", words: "Round the total down." } as const;
		assert.deepEqual(begun(await shop.tick("ship", { answers: [words] })), ["ship"]);
	});
});

describe("what is reviewed beside its checks, as ever", () => {
	it("is what an agent's repair made of it after a red run", async (t) => {
		const { shop, pull } = await mergedAfterRed(t, "PENDING");
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		pushed(shop, pull);
		await shop.finish("ship", 12);

		assert.deepEqual(begun(await shop.tick("review")), ["review"]);
	});

	it("is what a person pushed onto it", async (t) => {
		const { shop, pull } = await mergedAfterRed(t, "PENDING");
		pushed(shop, pull);

		assert.deepEqual(begun(await shop.tick("review")), ["review"]);
	});

	it("is what GitHub merged into it once more after its checks turned green", async (t) => {
		const { shop, pull, asked } = await mergedAfterRed(t, "PENDING");
		shop.setChecks(pull, "SUCCESS");
		await mergedAgain(shop, pull, "PENDING");

		assert.deepEqual([begun(await shop.tick("review")), asked().length], [["review"], 2]);
	});

	it("is what was only behind, also where a repair of a red check came before", async (t) => {
		const { shop, pull, asked } = red(t, 0);
		await shop.tick("ship");
		done(shop, pull, HEAD_2, "PENDING");
		await shop.finish("ship", 12);
		Object.assign(pull, { mergeable: "MERGEABLE", mergeStateStatus: "BEHIND" });
		await shop.tick("ship");
		assert.deepEqual(asked(), [{ path: UP, expected_head_sha: HEAD_2 }]);
		done(shop, pull, HEAD_3, "PENDING");
		pull.mergeStateStatus = "CLEAN";

		assert.deepEqual(begun(await shop.tick("review")), ["review"]);
	});

	it("is what was never red and has no checks", async (t) => {
		const shop = new Shop(t);
		shop.setChecks(shop.addPull(), null);

		assert.deepEqual(begun(await shop.tick("review")), ["review"]);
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
