// What one question says of many repositories, and for which loop something changed.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { REFUSALS } from "../../../shared/test/rate-limit.ts";
import { type Glance, glance } from "../../engine/glance.ts";
import type { Program } from "../../engine/run.ts";
import type { Loop } from "../../engine/shapes.ts";
import { checkNamed, commitWith, contextsOf, type PlayedCommit, QUEUED, suites } from "./played-checks.ts";
import { by, HEAD_1, HEAD_2, nodes, OUTSIDER, type PlayedPull } from "./played-github.ts";
import { Shop } from "./shop.ts";

const SHOP = { repositories: ["acme/shop"], label: "factory" };

async function seenBy(shop: Shop): Promise<Glance> {
	const { seen } = await glance(shop.run, SHOP);
	return seen.get("acme/shop")!;
}

/** Which loops have news after `change`. */
async function newsAfter(shop: Shop, change: () => void): Promise<readonly Loop[]> {
	const before = await seenBy(shop);
	change();
	const now = await seenBy(shop);
	return (["code", "review", "ship"] as const).filter((loop) => !isDeepStrictEqual(before[loop], now[loop]));
}

/** An issue with the label and an open pull request whose checks run. */
function busy(t: TestContext): { readonly shop: Shop; readonly pull: PlayedPull } {
	const shop = new Shop(t);
	shop.addIssue();
	const pull = shop.addPull({ reviewThreads: nodes() });
	shop.comment(pull, "kim", "Why?");
	shop.setChecks(pull, "PENDING");
	return { shop, pull };
}

describe("a glance", () => {
	it("is one question, and shows nothing new while nothing happens", async (t) => {
		const { shop } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => {}), []);
		assert.equal(shop.calls.length, 2, "one each time");
	});

	it("has news of an issue for coding alone", async (t) => {
		const { shop } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => shop.addIssue({ number: 8 })), ["code"]);
		assert.deepEqual(await newsAfter(shop, () => shop.changedAt.set(8, "2026-12-22T11:00:00Z")), ["code"]);
		assert.deepEqual(await newsAfter(shop, () => shop.addIssue({ number: 9, labels: ["bug"] })), []);
	});

	it("has news of a push for reviewing and shipping", async (t) => {
		const { shop, pull } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => shop.push(pull, HEAD_2)), ["review", "ship"]);
	});

	it("has news of checks once they are done, not while they start or run", async (t) => {
		const { shop, pull } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => shop.setChecks(pull, null)), []);
		assert.deepEqual(await newsAfter(shop, () => shop.setChecks(pull, "EXPECTED")), []);
		assert.deepEqual(await newsAfter(shop, () => shop.setChecks(pull, "SUCCESS")), ["review", "ship"]);
		assert.deepEqual(await newsAfter(shop, () => shop.setChecks(pull, "FAILURE")), ["review", "ship"]);
	});

	it("has news of what is said on a pull request for reviewing and shipping", async (t) => {
		const { shop } = busy(t);
		const said = () => shop.changedAt.set(12, "2026-12-22T11:00:00Z");
		assert.deepEqual(await newsAfter(shop, said), ["review", "ship"]);
	});

	it("has news of what holds a merge up for shipping alone", async (t) => {
		const { shop, pull } = busy(t);
		assert.deepEqual(
			await newsAfter(shop, () => {
				pull.reviewThreads.nodes[0]!.isResolved = true;
			}),
			["ship"],
		);
		assert.deepEqual(await newsAfter(shop, () => Object.assign(pull, { mergeStateStatus: "BEHIND" })), ["ship"]);
	});

	it("has news for all of a pull request that is opened or gone", async (t) => {
		const { shop, pull } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => shop.addPull({ number: 13 })), ["code", "review", "ship"]);
		assert.deepEqual(
			await newsAfter(shop, () => {
				pull.ended = "merged";
			}),
			["code", "review", "ship"],
		);
	});

	it("has news of the default branch for coding and shipping", async (t) => {
		const { shop } = busy(t);
		assert.deepEqual(await newsAfter(shop, () => shop.setMain("SUCCESS")), ["code", "ship"]);
		assert.deepEqual(await newsAfter(shop, () => shop.setMain("FAILURE")), ["code", "ship"]);
	});

	it("counts the open issues without the label, whoever wrote them, and no pull request", async (t) => {
		const { shop } = busy(t);
		const unlabelled = async () => (await seenBy(shop)).unlabelled;
		assert.equal(await unlabelled(), 0, "the only issue has it");
		assert.match(String(shop.calls.at(-1)!.args), /open: issues\(states: OPEN\) \{ totalCount \}/);
		shop.addIssue({ number: 8, labels: [] });
		shop.addIssue({ number: 9, labels: ["bug"], ...by(OUTSIDER) });
		assert.equal(await unlabelled(), 2);
		shop.issues.get(8)!.labels.push("factory");
		assert.equal(await unlabelled(), 1);
		shop.issues.get(9)!.open = false;
		assert.equal(await unlabelled(), 0);
	});

	it("reads an empty repository", async (t) => {
		const shop = new Shop(t);
		shop.repository.defaultBranchRef = null;
		assert.deepEqual((await seenBy(shop)).review, [0, []]);
	});
});

/** Its sum says it is over, and a workflow is still at work. */
function unfinished(oid: string): PlayedCommit {
	return { ...commitWith(oid, "SUCCESS"), checkSuites: suites(QUEUED) };
}

describe("a tick says that nothing is open", () => {
	const isQuiet = async (shop: Shop) => (await shop.tick("ship")).isQuiet;

	it("where all work is over", async (t) => {
		const { shop, pull } = busy(t);
		assert.equal(await isQuiet(shop), undefined);
		pull.ended = "merged";
		assert.equal((await shop.tick("code")).isQuiet, undefined, "its issue is open");
		shop.issues.get(7)!.open = false;
		await shop.tick("ship");
		assert.deepEqual([(await shop.tick("code")).isQuiet, await isQuiet(shop)], [true, true]);
	});

	it("but not while checks of the default branch go on whose end a glance may not show", async (t) => {
		const shop = new Shop(t);
		assert.equal(await isQuiet(shop), true);
		shop.repository.defaultBranchRef!.target = { ...shop.repository.defaultBranchRef!.target, ...unfinished(HEAD_1) };
		assert.equal(await isQuiet(shop), undefined);
	});
});

describe("a tick says what a glance may not show the end of", () => {
	it("checks that count as running though GitHub's sum is over, not those it sums as running", async (t) => {
		const { shop, pull } = busy(t);
		assert.equal((await shop.tick("ship")).endsUnseen, undefined);

		pull.commits = { nodes: [{ commit: unfinished(HEAD_1) }] };
		assert.equal((await shop.tick("ship")).endsUnseen, true);
	});

	it("a push whose checks GitHub doesn't show yet", async (t) => {
		const { shop, pull } = busy(t);
		pull.headRefOid = HEAD_2;
		assert.equal((await shop.tick("ship")).endsUnseen, true);
	});

	it("cancelled checks that run once more", async (t) => {
		const { shop, pull } = busy(t);
		const statusCheckRollup = { state: "FAILURE", contexts: contextsOf(checkNamed("test", "CANCELLED", 5)) };
		pull.commits = { nodes: [{ commit: { oid: HEAD_1, statusCheckRollup, checkSuites: suites() } }] };
		shop.rest["actions/runs/5"] = { status: "completed", run_attempt: 1 };
		shop.rest["actions/runs/5/rerun-failed-jobs"] = {};
		assert.equal((await shop.tick("ship")).endsUnseen, true);
	});

	it("those of a pull request only where the loop waits for them", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull({ isDraft: true });
		pull.commits = { nodes: [{ commit: unfinished(HEAD_1) }] };
		assert.equal((await shop.tick("ship")).endsUnseen, undefined, "a draft goes nowhere");

		Object.assign(pull, { isDraft: false, ...by(OUTSIDER), headRefName: "voucher" });
		assert.equal((await shop.tick("ship")).endsUnseen, undefined, "it isn't ours to merge");
		assert.equal((await shop.tick("review")).endsUnseen, true, "a card comes once they are done");
	});

	it("those of the default branch only while its repair is open", async (t) => {
		const shop = new Shop(t);
		const atWork = () => {
			shop.repository.defaultBranchRef = { name: "main", target: unfinished("c".repeat(40)) };
		};
		atWork();
		assert.equal((await shop.tick("ship")).endsUnseen, undefined, "nothing waits for them");

		shop.setMain("FAILURE");
		await shop.tick("code");
		atWork();
		assert.equal((await shop.tick("ship")).endsUnseen, true);
	});
});

describe("a glance at many repositories", () => {
	const names = Array.from({ length: 12 }, (_, at) => `acme/r${at}`);

	it("asks about ten of them in one question", async (t) => {
		const shop = new Shop(t);
		const { seen } = await glance(shop.run, { repositories: names, label: "factory" });
		assert.deepEqual([...seen.keys()], names);
		assert.equal(shop.calls.length, 2);
		assert.ok(shop.calls[1]!.args.includes("n1=r11"));
	});

	it("shows the others where GitHub refuses one", async (t) => {
		const shop = new Shop(t);
		await seenBy(shop);
		const run = async (program: Program) => {
			const ran = await shop.run(program);
			const { data } = JSON.parse(ran.stdout) as { data: Record<string, unknown> };
			const errors = [{ type: "NOT_FOUND", path: ["r1"] }];
			return { code: 1, stdout: JSON.stringify({ data: { ...data, r1: null }, errors }), stderr: "gh: Not Found" };
		};
		const { seen, isLow } = await glance(run, { repositories: names.slice(0, 3), label: "factory" });
		assert.deepEqual([[...seen.keys()], isLow], [["acme/r0", "acme/r2"], false]);
	});

	it("fails in GitHub's words where it answers nothing", async (t) => {
		const shop = new Shop(t);
		shop.refusals = { "query Glance": { stderr: "gh: Bad gateway (HTTP 502)" } };
		await assert.rejects(glance(shop.run, SHOP), /GitHub said: gh: Bad gateway/);
	});
});

describe("GitHub's allowance", () => {
	it("is little below a fifth of what a sign-in has in an hour", async (t) => {
		const shop = new Shop(t);
		const isLow = async (remaining: number) => {
			shop.allowance = { limit: 5000, remaining };
			return (await glance(shop.run, SHOP)).isLow;
		};
		assert.deepEqual(
			[await isLow(5000), await isLow(1000), await isLow(999), await isLow(0)],
			[false, false, true, true],
		);
	});

	it("is little where GitHub says it is used up, or that it was asked too fast", async (t) => {
		const shop = new Shop(t);
		for (const stderr of REFUSALS) {
			shop.refusals = { "query Glance": { stderr } };
			assert.deepEqual(await glance(shop.run, SHOP), { isLow: true, seen: new Map() });
		}
	});

	it("is not little where GitHub rations nothing", async (t) => {
		const shop = new Shop(t);
		const run = async (program: Program) => {
			const ran = await shop.run(program);
			return { ...ran, stdout: ran.stdout.replace(/"rateLimit":\{[^}]*\}/, '"rateLimit":null') };
		};
		shop.allowance = { limit: 5000, remaining: 0 };
		assert.equal((await glance(run, SHOP)).isLow, false);
	});
});
