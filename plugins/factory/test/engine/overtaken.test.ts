// A check that ran again on the same commit. A wrong green is a wrong merge, so a red one is taken back by a later pass of the
// very same check alone.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Answer } from "../../engine/answer.ts";
import { glance } from "../../engine/glance.ts";
import { checksOf } from "../../engine/pull.ts";
import { checkNamed, contextsOf, type PlayedCheck, type PlayedSuite, suites } from "./played-checks.ts";
import { HEAD_1 } from "./played-github.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const LINT = "lint / run";
const failed = (run = 1, more = {}) => checkNamed(LINT, "FAILURE", run, { began: 0, ...more });
const passed = (run = 2, more = {}) => checkNamed(LINT, "SUCCESS", run, { began: 8, ...more });
const cancelled = (more = {}) => checkNamed(LINT, "CANCELLED", 1, { began: 0, ...more });
const other = checkNamed("test / run", "SUCCESS", 3, { workflow: 2 });

/** GitHub's own sum: any run that failed counts for ever. */
function stateOf(checks: readonly PlayedCheck[]): string {
	const ends = checks.map((check) => (check.__typename === "CheckRun" ? check.conclusion : check.state));
	if (ends.some((end) => end !== null && !["SUCCESS", "NEUTRAL", "SKIPPED", "PENDING"].includes(end)))
		return "FAILURE";
	return ends.some((end) => end === null || end === "PENDING") ? "PENDING" : "SUCCESS";
}

function commitWith(checks: readonly PlayedCheck[], { more = false, queued = [] as PlayedSuite[] } = {}) {
	const contexts = { ...contextsOf(...checks), pageInfo: { hasNextPage: more } };
	return { oid: HEAD_1, statusCheckRollup: { state: stateOf(checks), contexts }, checkSuites: suites(...queued) };
}

const seen = (checks: readonly PlayedCheck[], more = {}) => checksOf(new Answer(commitWith(checks, more)));

describe("a check that ran again on the same commit", () => {
	const GREEN: Readonly<Record<string, readonly PlayedCheck[]>> = {
		"failed, and then passed": [failed(), passed(), other],
		"was cancelled a second after the one that passed began": [cancelled({ began: 7, ended: 9 }), passed(), other],
		"was cancelled before it began": [
			cancelled({ began: null, ended: null, made: 0 }),
			passed(2, { made: 8 }),
			other,
		],
		"failed twice, and then passed": [failed(), failed(2, { began: 4 }), passed(3), other],
		"passed, and was left out after that": [failed(), passed(), checkNamed(LINT, "SKIPPED", 4, { began: 20 }), other],
	};
	for (const [what, checks] of Object.entries(GREEN))
		it(`is green where it ${what}`, () => {
			const { redChecks, cancelledRuns, checks: sum } = seen(checks);
			assert.deepEqual([sum, redChecks, cancelledRuns], ["green", [], []]);
		});

	const twice = [failed(2, { began: 8 }), passed(2, { began: 8 })];
	const RED: Readonly<Record<string, readonly PlayedCheck[]>> = {
		"failed, and was left out after that": [failed(), checkNamed(LINT, "SKIPPED", 2, { began: 8 }), other],
		"failed, and ended neutral after that": [failed(), checkNamed(LINT, "NEUTRAL", 2, { began: 8 }), other],
		"failed, and was cancelled after that": [failed(), checkNamed(LINT, "CANCELLED", 2, { began: 8 }), other],
		"passed, and then failed": [passed(1, { began: 0 }), failed(2, { began: 8 }), other],
		"failed after the one that passed had begun": [failed(1, { began: 7, ended: 9 }), passed(), other],
		"passed, and an older run of it was run once more and failed": [
			failed(1, { began: 20, made: 0 }),
			passed(),
			other,
		],
		"passed in a newer run for another event": [failed(), passed(2, { event: "push" }), other],
		"passed in a second file of the same name": [failed(), passed(2, { workflow: 9 }), other],
		"passed in one of two jobs of its name": [failed(), ...twice, other],
		"passed under another name of a matrix": [failed(), checkNamed("lint (new)", "SUCCESS", 2, { began: 8 }), other],
		"passed, but another one ended in a way nobody knows": [failed(), passed(), checkNamed("e2e", "PUZZLED", 5)],
		"passed, but a commit status failed": [
			failed(),
			passed(),
			{ __typename: "StatusContext", context: "deploy", state: "ERROR", targetUrl: null },
		],
		"passed in another service's check, which has no run": [checkNamed(LINT, "FAILURE"), passed(), other],
	};
	for (const [what, checks] of Object.entries(RED))
		it(`is red where it ${what}`, () => assert.equal(seen(checks).checks, "red"));

	it("is red where there is more than one page of them", () => {
		assert.equal(seen([failed(), passed(), other], { more: true }).checks, "red");
	});

	it("names only the newest failure, so that nobody repairs what is repaired", () => {
		assert.deepEqual(seen([failed(), failed(2, { began: 8, page: 2 }), other]).redChecks, [
			`${LINT} https://ci.example/2`,
		]);
	});

	it("runs while the newer one does, waits for a machine, or has no job yet", () => {
		const again = checkNamed(LINT, null, 2, { began: 8 });
		assert.deepEqual([seen([failed(), again]).checks, seen([failed(), again]).endsUnseen], ["running", true]);
		assert.equal(seen([failed(), checkNamed(LINT, null, 2, { began: null, made: 8 })]).checks, "running");

		const queued = { queued: [{ status: "QUEUED", workflowRun: { databaseId: 2 } }] as unknown as PlayedSuite[] };
		const { checks, cancelledRuns } = seen([cancelled(), other], queued);
		assert.deepEqual([checks, cancelledRuns], ["running", []], "the older run isn't asked for again");
		assert.equal(seen([failed(), other], queued).checks, "red", "a failure has nothing to wait for");
	});

	it("is asked for again where it was cancelled and then only left out", () => {
		const { checks, cancelledRuns } = seen([cancelled(), checkNamed(LINT, "SKIPPED", 2, { began: 8 }), other]);
		assert.deepEqual([checks, cancelledRuns], ["red", [1]]);
	});

	it("keeps GitHub's own sum where nothing was taken back", () => {
		assert.equal(seen([passed(), other]).checks, "green");
		assert.equal(seen([checkNamed(LINT, "SKIPPED", 1)]).checks, "green");
		assert.equal(seen([checkNamed(LINT, null, 1), other]).checks, "running");
	});
});

describe("a pull request whose check failed for its text, and passed once that was put right", () => {
	it("is merged, and nobody repairs it", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		pull.commits = { nodes: [{ commit: commitWith([failed(), passed(), other]) }] };
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		assert.equal(pull.ended, "merged");
	});

	it("is news for the glance when it runs again, though GitHub's sum stays the same", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		const glanced = async (...checks: PlayedCheck[]) => {
			pull.commits = { nodes: [{ commit: commitWith(checks) }] };
			const { seen: all } = await glance(shop.run, { repositories: ["acme/shop"], label: "factory" });
			return JSON.stringify(all.get("acme/shop"));
		};
		assert.notEqual(await glanced(failed(), other), await glanced(failed(), passed(), other));
		assert.equal(await glanced(passed(), other), await glanced(passed(), other, passed(4)), "green is no news again");
	});

	it("doesn't hold the default branch for red either", async (t) => {
		const shop = new Shop(t);
		const { oid: _, ...rest } = commitWith([failed(), passed(), other]);
		shop.repository.defaultBranchRef = { name: "main", target: { oid: "a".repeat(40), ...rest } };
		assert.deepEqual(kinds(await shop.tick("code")), []);
	});
});
