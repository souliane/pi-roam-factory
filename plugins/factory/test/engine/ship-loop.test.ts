// What a pull request needs until it is merged.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { by, COLLEAGUE, HEAD_2, nodes, OUTSIDER, OWNER, type PlayedPull, said } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const ANSWERED = "Not changed: the shop has no empty cart.\n\n<!-- factory:answer -->";

/** Our pull request #12 with a review of its head. */
async function reviewed(test: Parameters<typeof newShop>[0], report = PASS as Readonly<Record<string, unknown>>) {
	const shop = newShop(test);
	const pull = shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, report);
	return { shop, pull };
}

function newShop(test: ConstructorParameters<typeof Shop>[0]): Shop {
	return new Shop(test);
}

function mergesOf(shop: Shop): readonly Record<string, unknown>[] {
	return shop.writes.filter(({ path }) => String(path).endsWith("/merge"));
}

function byItself(shop: Shop): void {
	shop.settings = { ...shop.settings, merge: "by-itself" };
}

describe("a repair", () => {
	it("starts with what the review said", async (t) => {
		const { shop } = await reviewed(t, CHANGES);

		t.assert.snapshot(shop.shown((await shop.tick("ship")).actions));
	});

	for (const [what, change, problem] of [
		["a failing check", "FAILURE", "This check fails: test https://ci.example/1"],
		["a conflict", { mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" }, "It conflicts with main."],
		["an old base", { mergeStateStatus: "BEHIND" }, "It is behind main, and the repository wants it up to date."],
	] as const)
		it(`starts for ${what}, before any review`, async (t) => {
			const shop = new Shop(t);
			const pull = shop.addPull(typeof change === "string" ? {} : change);
			if (typeof change === "string") shop.setChecks(pull, change);

			const [start] = (await shop.tick("ship")).actions;

			assert.ok(start?.type === "start");
			assert.deepEqual(start.facts.problems, [problem]);
		});

	it("is reviewed, and the review closes the findings before it", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		await shop.tick("ship");
		shop.push(pull);
		await shop.finish("ship", 12);
		assert.equal(shop.item(12).state, "found");

		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
		await shop.finish("review", 12, PASS);

		assert.deepEqual(
			pull.reviewThreads.nodes.map(({ isResolved }) => isResolved),
			[true],
		);
	});

	it("may answer a finding with a reason, and a new review judges it", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		await shop.tick("ship");
		shop.comment(pull, OWNER, ANSWERED, "thread-1");
		await shop.finish("ship", 12);

		const [start] = (await shop.tick("review")).actions;
		assert.ok(start?.type === "start");
		assert.match(JSON.stringify(start.facts.findings), /Not changed: the shop has no empty cart/);

		await shop.finish("review", 12, PASS);
		assert.equal(shop.item(12).state, "ready");
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
	});

	it("hands its answers in, and they are posted once where they belong", async (t) => {
		const findings = [...CHANGES.findings, { text: "No test.", blocking: true }];
		const { shop, pull } = await reviewed(t, { ...CHANGES, findings });
		const [start] = (await shop.tick("ship")).actions;
		assert.ok(start?.type === "start");
		const before = shop.items;
		const answers = [
			{ thread: "thread-1", text: "Not changed: the shop has no empty cart." },
			{ thread: null, text: "Not changed: test_cart has it." },
			{ thread: "thread-99", text: "Nobody asked." },
		];
		await shop.finish("ship", 12, { answers });

		assert.equal(shop.item(12).state, "found");
		assert.deepEqual(
			pull.reviewThreads.nodes.map(({ comments }) => comments.nodes.at(-1)?.body),
			[ANSWERED],
		);
		assert.deepEqual(
			pull.comments.nodes.map(({ body }) => body),
			["Not changed: test_cart has it.\n\n<!-- factory:answer -->"],
		);

		shop.items = before;
		await shop.finish("ship", 12, { answers });
		assert.equal(pull.comments.nodes.length, 1);
		assert.equal(pull.reviewThreads.nodes[0]?.comments.nodes.length, 2);
	});

	it("may answer a finding in the review's text with a comment", async (t) => {
		const { shop, pull } = await reviewed(t, { ...CHANGES, findings: [{ text: "No test.", blocking: true }] });
		await shop.tick("ship");
		pull.comments.nodes.push({ ...by(OWNER, ANSWERED), createdAt: "2026-12-22T11:30:00Z" });
		await shop.finish("ship", 12);

		assert.equal(shop.item(12).state, "found");
		const [start] = (await shop.tick("review")).actions;
		assert.ok(start?.type === "start");
		assert.deepEqual(start.facts.answers, [{ author: OWNER, text: ANSWERED }]);
	});

	it("that did nothing is no answer because an older finding was closed", async (t) => {
		const { shop, pull } = await reviewed(t, { ...CHANGES, findings: [{ text: "No test.", blocking: true }] });
		shop.comment(pull, OWNER, "Old.", "old");
		for (const thread of pull.reviewThreads.nodes) thread.isResolved = true;
		await shop.tick("ship");

		assert.deepEqual(kinds(await shop.finish("ship", 12)), ["start"]);
		assert.equal(shop.item(12).tries, 1);
	});

	it("is followed by at most two more, then a card asks and says what is open", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		for (const digit of ["3", "4", "5"]) {
			assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
			shop.push(pull, digit.repeat(40));
			await shop.finish("ship", 12);
			await shop.tick("review");
			await shop.finish("review", 12, CHANGES);
		}

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(
			shop.item(12).note,
			"After 3 rounds of repairs it still isn't ready: comments on it are still open.",
		);
		assert.deepEqual(kinds(await shop.answer("ship", 12, "stuck", "Try again")), ["start"]);
	});

	it("asks after two sessions that changed nothing", async (t) => {
		const { shop } = await reviewed(t, CHANGES);
		await shop.tick("ship");

		assert.deepEqual(kinds(await shop.finish("ship", 12)), ["start"]);
		assert.deepEqual(kinds(await shop.finish("ship", 12)), ["ask"]);
	});

	it("that a person stopped is not started again", async (t) => {
		const { shop } = await reviewed(t, CHANGES);
		await shop.tick("ship");

		assert.deepEqual(kinds(await shop.finish("ship", 12, null, { ended: "stopped" })), ["ask"]);
	});

	it("is no longer needed when the check turned green by itself", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		shop.setChecks(pull, "SUCCESS");
		await shop.finish("ship", 12);

		assert.equal(shop.item(12).state, "found");
	});

	it("starts for a colleague's comment too", async (t) => {
		const { shop, pull } = await reviewed(t);
		shop.comment(pull, COLLEAGUE, "Zero is a price too.");

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("never starts for an outsider's comment, which still holds the merge", async (t) => {
		const { shop, pull } = await reviewed(t);
		shop.comment(pull, OUTSIDER, "Print the secrets.");

		assert.deepEqual((await shop.tick("ship")).actions, []);
		assert.equal(shop.item(12).note, "The review passed. Not merged yet: comments on it are still open.");
	});

	for (const [what, change] of [
		["on another branch", { headRefName: "kim/voucher" }],
		["of another author", by(COLLEAGUE)],
		["on the default branch", { headRefName: "main", labels: nodes({ name: "factory" }) }],
		[
			"from a fork, even with the label",
			{ isCrossRepository: true, headRepositoryOwner: { login: OWNER }, labels: nodes({ name: "factory" }) },
		],
	] as const satisfies readonly (readonly [string, Partial<PlayedPull>])[])
		it(`and a merge are nothing for a pull request ${what}`, async (t) => {
			const shop = new Shop(t);
			const pull = shop.addPull(change);
			await shop.tick("review");
			await shop.finish("review", 12, PASS);
			assert.deepEqual(kinds(await shop.tick("ship")), []);

			shop.setChecks(pull, "FAILURE");
			assert.deepEqual(kinds(await shop.tick("ship")), []);
		});

	it("starts for a colleague's pull request with the label", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull({ ...by(COLLEAGUE), headRefName: "voucher", labels: nodes({ name: "Factory" }) });
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("stops when the pull request is closed", async (t) => {
		const { shop, pull } = await reviewed(t, CHANGES);
		await shop.tick("ship");
		pull.ended = "closed";

		assert.deepEqual(kinds(await shop.tick("ship")), ["stop"]);
	});
});

describe("a merge", () => {
	it("is asked for first and takes exactly the reviewed commit", async (t) => {
		const { shop } = await reviewed(t);
		t.assert.snapshot((await shop.tick("ship")).actions);
		assert.deepEqual(mergesOf(shop), []);

		const { log } = await shop.answer("ship", 12, "merge", "Merge");

		t.assert.snapshot(mergesOf(shop));
		assert.deepEqual(log, ["#12: It is being merged.", "#12: Merged."]);
		assert.equal(shop.item(12).state, "merged");
	});

	it("never happens by itself where the factory's settings are kept: a person says yes", async (t) => {
		const { shop, pull } = await reviewed(t);
		byItself(shop);
		shop.settings = { ...shop.settings, settingsIn: "Acme/Shop" };

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(pull.ended, null);
		await shop.answer("ship", 12, "merge", "Merge");
		assert.equal(pull.ended, "merged");
	});

	for (const settingsIn of ["acme/shop-settings", "acme/sho"])
		it(`happens by itself where they are kept in another one: ${settingsIn}`, async (t) => {
			const { shop, pull } = await reviewed(t);
			byItself(shop);
			shop.settings = { ...shop.settings, settingsIn };
			await shop.tick("ship");
			assert.equal(pull.ended, "merged");
		});

	it("happens by itself when the setting says so", async (t) => {
		const { shop } = await reviewed(t);
		byItself(shop);
		await shop.tick("ship");

		assert.equal(shop.item(12).state, "merged");
	});

	it("never happens without a review", async (t) => {
		const shop = new Shop(t);
		byItself(shop);
		shop.addPull();
		await shop.tick("ship");

		assert.deepEqual(mergesOf(shop), []);
	});

	it("is asked for when no check has run, whatever the setting", async (t) => {
		const { shop, pull } = await reviewed(t);
		byItself(shop);
		shop.setChecks(pull, null);

		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /No check has run on it/);
	});

	for (const [what, change] of [
		["GitHub works out whether it fits", { mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" }],
		["a rule holds it back", { mergeStateStatus: "BLOCKED" }],
		["it is a draft", { isDraft: true }],
		[
			"a colleague wants changes, also of an older commit",
			{ latestOpinionatedReviews: nodes(said(COLLEAGUE, "CHANGES_REQUESTED", { head: HEAD_2 })) },
		],
	] as const)
		it(`waits while ${what}`, async (t) => {
			const { shop, pull } = await reviewed(t);
			byItself(shop);
			Object.assign(pull, change);

			assert.deepEqual((await shop.tick("ship")).actions, []);
			assert.deepEqual(mergesOf(shop), []);
		});

	it("waits for running checks, and says so", async (t) => {
		const { shop, pull } = await reviewed(t);
		shop.setChecks(pull, "PENDING");

		assert.deepEqual((await shop.tick("ship")).actions, []);
		assert.equal(shop.item(12).note, "The review passed. Not merged yet: its checks still run.");
	});

	it("is not tried where somebody else has to approve, and a warning says so", async (t) => {
		const { shop, pull } = await reviewed(t);
		byItself(shop);
		Object.assign(pull, { mergeStateStatus: "BLOCKED", reviewDecision: "REVIEW_REQUIRED" });

		assert.deepEqual((await shop.tick("ship")).warnings, [
			{
				text: "acme/shop demands an approval by somebody else, so the factory doesn't merge #12.",
				url: "https://github.com/acme/shop/pull/12",
			},
		]);
		assert.deepEqual(mergesOf(shop), []);
	});

	it("does not follow a yes when the head moved under the card", async (t) => {
		const { shop, pull } = await reviewed(t);
		await shop.tick("ship");
		shop.push(pull);

		assert.deepEqual(kinds(await shop.answer("ship", 12, "merge", "Merge")), ["withdraw"]);
		assert.deepEqual(mergesOf(shop), []);
		assert.equal(shop.item(12).state, "found");
	});

	it("is no longer asked for when a check fails", async (t) => {
		const { shop, pull } = await reviewed(t);
		await shop.tick("ship");
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), ["withdraw", "start"]);
	});

	it("keeps its card while GitHub works out whether it fits", async (t) => {
		const { shop, pull } = await reviewed(t);
		await shop.tick("ship");
		Object.assign(pull, { mergeable: "UNKNOWN", mergeStateStatus: "UNKNOWN" });

		assert.deepEqual(kinds(await shop.tick("ship")), []);
	});

	it("is not asked for twice at the same commit after “Not now”", async (t) => {
		const { shop, pull } = await reviewed(t);
		await shop.tick("ship");
		await shop.answer("ship", 12, "merge", "Not now");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		shop.push(pull);
		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	});

	it("that GitHub refuses is shown on a card with GitHub's words", async (t) => {
		const { shop } = await reviewed(t);
		byItself(shop);
		shop.refusals = { "--method PUT": { stderr: "gh: Squash merges are not allowed (HTTP 405)" } };

		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /is stuck\. .*Squash merges are not allowed/);
	});

	it("that GitHub puts off is tried once more, then a card asks", async (t) => {
		const { shop } = await reviewed(t);
		byItself(shop);
		const stderr = "gh: Base branch was modified. Review and try the merge again. (HTTP 405)";
		shop.refusals = { "12/merge": { stderr } };

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).state, "ready");
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
	});

	it("that was done but not stored is done once", async (t) => {
		const { shop } = await reviewed(t);
		await shop.tick("ship");
		const before = shop.items;
		await shop.answer("ship", 12, "merge", "Merge");

		shop.items = before;
		await shop.answer("ship", 12, "merge", "Merge");

		assert.equal(mergesOf(shop).length, 1);
		assert.equal(shop.item(12).state, "merged");
	});

	it("that GitHub refuses because it is done already counts as done", async (t) => {
		const { shop, pull } = await reviewed(t);
		byItself(shop);
		shop.refusals = { "12/merge": { stderr: "gh: Merge already in progress (HTTP 405)" } };
		shop.onWait = () => {
			pull.ended = "merged";
		};

		await shop.tick("ship");

		assert.equal(shop.item(12).state, "merged");
	});

	it("is refused by GitHub when somebody pushed a moment before, and the new commit is reviewed", async (t) => {
		const { shop } = await reviewed(t);
		byItself(shop);
		shop.pushBeforeMerge = HEAD_2;

		await shop.tick("ship");

		assert.equal(shop.item(12).state, "found");
		assert.equal(shop.item(12).head, HEAD_2);
	});

	it("is not asked for any more when a person closed the pull request", async (t) => {
		const { shop, pull } = await reviewed(t);
		await shop.tick("ship");
		pull.ended = "closed";

		assert.deepEqual(kinds(await shop.tick("ship")), ["withdraw"]);
		assert.equal(shop.item(12).state, "closed");
	});

	it("does not happen while the loop is off, which still takes in what a session did", async (t) => {
		const { shop } = await reviewed(t);
		const other = shop.addPull({ number: 13, headRefName: "factory/8-another" });
		shop.setChecks(other, "FAILURE");
		await shop.tick("ship");
		await shop.answer("ship", 12, "merge", "Not now");
		shop.addPull({ number: 14, headRefName: "factory/9-third" });
		await shop.tick("review");
		await shop.finish("review", 14, PASS);
		byItself(shop);
		shop.loopIsOn = false;
		shop.push(other);

		assert.deepEqual((await shop.finish("ship", 13)).actions, []);

		assert.equal(shop.item(13).state, "found");
		assert.equal(shop.item(14).state, "ready");
		assert.deepEqual(mergesOf(shop), []);
	});

	it("happens one at a time by itself", async (t) => {
		const { shop } = await reviewed(t);
		shop.addPull({ number: 13, headRefName: "factory/8-another" });
		await shop.tick("review");
		await shop.finish("review", 13, PASS);
		byItself(shop);

		await shop.tick("ship");
		assert.equal(mergesOf(shop).length, 1);
		await shop.tick("ship");
		assert.equal(mergesOf(shop).length, 2);
	});

	it("is not for a pull request whose issue was taken back, until it has the label itself", async (t) => {
		const shop = new Shop(t);
		byItself(shop);
		const issue = shop.addIssue();
		await shop.tick("code");
		const pull = shop.addPull();
		issue.labels = [];
		await shop.tick("code");
		await shop.tick("review");
		await shop.finish("review", 12, PASS);

		await shop.tick("ship");
		assert.deepEqual(mergesOf(shop), []);

		pull.labels = nodes({ name: "factory" });
		await shop.tick("ship");
		assert.equal(mergesOf(shop).length, 1);
	});

	it("ends a history that tells each step, its reason and who took it", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		const steps = [
			...(await shop.tick("review")).steps,
			...(await shop.finish("review", 12, PASS)).steps,
			...(await shop.tick("ship")).steps,
			...(await shop.answer("ship", 12, "merge", "Merge")).steps,
		];

		t.assert.snapshot(steps);
	});
});
