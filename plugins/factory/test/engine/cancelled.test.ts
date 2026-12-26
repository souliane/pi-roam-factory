// Checks that were cancelled run once more by themselves before anybody repairs.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { checkNamed, contextsOf, type PlayedCheck, suites } from "./played-checks.ts";
import { by, COLLEAGUE, HEAD_1, type PlayedPull } from "./played-github.ts";
import { kinds, Shop } from "./shop.ts";

const RUN = "actions/runs/5";
const AGAIN = `repos/acme/shop/${RUN}/rerun-failed-jobs`;

/** #12 with these red checks; GitHub's run 5 ended, at its first try unless `run` says otherwise. */
function red(
	test: TestContext,
	checks: readonly PlayedCheck[],
	run: object = {},
	change: Partial<PlayedPull> = {},
	state = "FAILURE",
) {
	const shop = new Shop(test);
	const rollup = { state, contexts: contextsOf(...checks) };
	const commits = { nodes: [{ commit: { oid: HEAD_1, statusCheckRollup: rollup, checkSuites: suites() } }] };
	shop.addPull({ commits, ...change });
	shop.rest[RUN] = { status: "completed", run_attempt: 1, ...run };
	shop.rest[`${RUN}/rerun-failed-jobs`] = {};
	const asked = () => shop.writes.filter(({ path }) => path === AGAIN).length;
	return { shop, asked };
}

const cancelled = (name = "test", run: number | null = 5) => checkNamed(name, "CANCELLED", run);

describe("a check that was cancelled", () => {
	it("runs once more, and nobody repairs meanwhile", async (t) => {
		const { shop, asked } = red(t, [cancelled(), cancelled("lint")]);
		const { actions, log } = await shop.tick("ship");

		assert.deepEqual([actions, asked()], [[], 1]);
		assert.deepEqual(log, ["#12: its checks were cancelled, so they run once more."]);
		assert.deepEqual([shop.item(12).state, shop.item(12).note], ["found", "Waits for Reviewing."]);
	});

	it("is waited for while it runs again, also when GitHub still shows the old end", async (t) => {
		const { shop, asked } = red(t, [cancelled()], { status: "queued", run_attempt: 2 });
		const { actions, log } = await shop.tick("ship");
		assert.deepEqual([actions, log, asked()], [[], [], 0]);
	});

	for (const state of ["PENDING", "FAILURE"])
		for (const [what, other] of [
			["a run", checkNamed("test (pull_request)", null, 6)],
			["another service", { __typename: "StatusContext", context: "preview", state: "PENDING", targetUrl: null }],
		] as const)
			it(`is let be while ${what} still works on the same commit, though GitHub says ${state}`, async (t) => {
				const { shop, asked } = red(t, [cancelled(), other], {}, {}, state);
				assert.deepEqual([(await shop.tick("ship")).actions, asked()], [[], 0]);
				assert.equal(shop.item(12).note, "Waits for Reviewing.");
			});

	it("is waited for when GitHub runs only one of two again", async (t) => {
		const { shop, asked } = red(t, [cancelled("test", 6), cancelled()]);
		shop.rest["actions/runs/6"] = { status: "completed", run_attempt: 1 };
		shop.refusals = { "runs/6/rerun-failed-jobs": { stderr: "gh: This run is too old (HTTP 403)" } };
		assert.deepEqual([(await shop.tick("ship")).actions, asked()], [[], 1]);
	});

	it("gets a repair when it is cancelled again", async (t) => {
		const { shop, asked } = red(t, [cancelled()], { run_attempt: 2 });
		assert.deepEqual([kinds(await shop.tick("ship")), asked()], [["start"], 0]);
	});

	it("gets a repair when GitHub doesn't let us run it again", async (t) => {
		const { shop } = red(t, [cancelled()]);
		shop.refusals = { "rerun-failed-jobs": { stderr: "gh: Resource not accessible (HTTP 403)" } };
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("is asked for again at the next look when GitHub is out for a while, and nobody repairs meanwhile", async (t) => {
		const { shop, asked } = red(t, [cancelled()]);
		shop.refusals = { "rerun-failed-jobs": { stderr: "gh: Bad Gateway (HTTP 502)" } };
		await assert.rejects(shop.tick("ship"), /Bad Gateway/);
		const before = asked();
		shop.refusals = {};
		assert.deepEqual([(await shop.tick("ship")).actions, asked()], [[], before + 1]);
	});

	for (const [what, checks] of [
		["another check really fails", [cancelled(), checkNamed("lint", "FAILURE", 6)]],
		["it is another service's", [cancelled("deploy", null)]],
	] as const)
		it(`gets a repair at once when ${what}`, async (t) => {
			const { shop, asked } = red(t, checks);
			assert.deepEqual([kinds(await shop.tick("ship")), asked()], [["start"], 0]);
		});

	it("is left alone on a pull request that isn't ours, by the other loops and while Shipping is off", async (t) => {
		const others = red(t, [cancelled()], {}, { ...by(COLLEAGUE), headRefName: "voucher" });
		await others.shop.tick("ship");
		const ours = red(t, [cancelled()]);
		await ours.shop.tick("review");
		ours.shop.loopIsOn = false;
		await ours.shop.tick("ship");
		assert.deepEqual([others.asked(), ours.asked()], [0, 0]);
	});
});
