// A review begins while GitHub's checks still run.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { Start, TickOutput } from "../../engine/shapes.ts";
import { checkNamed, contextsOf, type PlayedCheck, type PlayedSuite, QUEUED, suites } from "./played-checks.ts";
import { by, HEAD_1, HEAD_2, OUTSIDER, OWNER, type PlayedPull } from "./played-github.ts";
import { nameForASecondLook } from "./samples.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const CHECK = "test https://ci.example/1";
const RED = [`This check fails: ${CHECK}`];
const ANSWERED = "Not changed: the shop has no empty cart.\n\n<!-- factory:answer -->";
const ANSWERS = [{ thread: "thread-1", text: "Not changed: the shop has no empty cart." }];

/** Our pull request #12 while its check still runs. */
function running(test: TestContext, change: Partial<PlayedPull> = {}) {
	const shop = new Shop(test);
	const pull = shop.addPull(change);
	shop.setChecks(pull, "PENDING");
	return { shop, pull };
}

/** The same, with a review of it that goes on. */
async function inReview(test: TestContext) {
	const found = running(test);
	await found.shop.tick("review");
	return found;
}

function withChecks(pull: PlayedPull, state: string, ...checks: PlayedCheck[]): void {
	const statusCheckRollup = { state, contexts: contextsOf(...checks) };
	pull.commits = { nodes: [{ commit: { oid: pull.headRefOid, statusCheckRollup, checkSuites: suites() } }] };
}

/** What GitHub says of the workflows of the head, beside the sum of its checks. */
function withWorkflows(pull: PlayedPull, ...found: PlayedSuite[]): void {
	for (const { commit } of pull.commits.nodes) commit.checkSuites = suites(...found);
}

/** The same, with a repair of what that review found that goes on. */
async function inRepair(test: TestContext) {
	const found = await inReview(test);
	await found.shop.finish("review", 12, CHANGES);
	await found.shop.tick("ship");
	return found;
}

function startIn({ actions }: TickOutput): Start {
	const [start, ...others] = actions;
	assert.ok(start?.type === "start" && others.length === 0, JSON.stringify(actions));
	return start;
}

function mergesOf(shop: Shop): readonly unknown[] {
	return shop.writes.filter(({ path }) => String(path).endsWith("/merge")).map(({ sha }) => sha);
}

describe("a pull request whose checks still run", () => {
	it("gets its review at once, and the reviewer is told which of them run", async (t) => {
		const { shop, pull } = running(t);
		const preview = { __typename: "StatusContext", context: "preview", state: "PENDING", targetUrl: null } as const;
		withChecks(pull, "PENDING", checkNamed("lint", "SUCCESS"), checkNamed("test", null), preview);

		const start = startIn(await shop.tick("review"));

		assert.deepEqual([start.task, start.facts.running_checks], ["review", [CHECK, "preview"]]);
		assert.equal(shop.item(12).note, "An agent reviews it.");
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).note, "An agent reviews it.");
	});

	it("waits for a free agent, and for nothing else", async (t) => {
		const { shop } = running(t);
		// As many beside #12 as Reviewing queues for a repository: the last one is one too many.
		for (let number = 13; number <= 22; number++)
			shop.setChecks(shop.addPull({ number, headRefName: `factory/${number}-another` }), "PENDING");

		assert.equal((await shop.tick("review")).actions.length, 10);
		assert.equal(shop.item(22).note, "Waits for a free agent.");
		assert.equal(startIn(await shop.finish("review", 12, PASS)).key, "acme/shop#22");
	});

	it("waits for Reviewing in the words of the Board, not for its checks", async (t) => {
		const { shop } = running(t);
		await shop.tick("ship");
		assert.equal(shop.item(12).note, "Waits for Reviewing.");

		shop.loopsOn = ["ship"];
		await shop.tick("ship");
		assert.equal(shop.item(12).note, "Waits, since Reviewing is switched off.");
	});

	it("is reviewed also where GitHub names none of them yet", async (t) => {
		const { shop, pull } = running(t);
		withChecks(pull, "EXPECTED");

		assert.deepEqual(startIn(await shop.tick("review")).facts.running_checks, []);
	});

	it("is the only one whose reviewer hears of checks", async (t) => {
		const shop = new Shop(t);
		shop.addPull();

		assert.ok(!("running_checks" in startIn(await shop.tick("review")).facts));
	});

	it("is repaired first when one of them is red already, and not reviewed before", async (t) => {
		const { shop, pull } = running(t);
		withChecks(pull, "FAILURE", checkNamed("test", "FAILURE"), checkNamed("e2e", null));

		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).note, "Its checks fail. It is reviewed once they are green.");
		const start = startIn(await shop.tick("ship"));
		const stillRuns = ["e2e https://ci.example/1"];
		assert.deepEqual([start.task, start.facts.problems, start.facts.running_checks], ["ship", RED, stillRuns]);
	});

	it("gets its second look while they run, too", async (t) => {
		const { shop } = running(t);
		nameForASecondLook(shop, "src/pay\n");
		shop.files.set(12, [{ filename: "src/pay/voucher.py", status: "modified", patch: "@@ -1 +1 @@\n-a\n+b" }]);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		assert.equal(shop.item(12).note, "Waits for Reviewing.");

		const start = startIn(await shop.tick("review"));
		assert.deepEqual([start.task, start.facts.running_checks], ["second", [CHECK]]);
	});
});

describe("checks that turn red", () => {
	it("during the review go with its findings into one repair", async (t) => {
		const { shop, pull } = await inReview(t);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), [], "nobody repairs while it is reviewed");
		assert.deepEqual(kinds(await shop.finish("review", 12, CHANGES)), []);

		const start = startIn(await shop.tick("ship"));
		assert.deepEqual([start.task, start.facts.problems], ["ship", RED]);
		assert.match(JSON.stringify(start.facts.findings), /An empty cart costs €-5\.00\./);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
	});

	it("during a review that passes get one repair", async (t) => {
		const { shop, pull } = await inReview(t);
		shop.setChecks(pull, "FAILURE");
		await shop.finish("review", 12, PASS);
		assert.equal(shop.item(12).note, "The review passed. Not merged yet: its checks fail.");

		assert.deepEqual(startIn(await shop.tick("ship")).facts.problems, RED);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
	});

	it("after the review passed get one repair", async (t) => {
		const { shop, pull } = await inReview(t);
		await shop.finish("review", 12, PASS);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(startIn(await shop.tick("ship")).facts.problems, RED);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
	});

	it("after a repair that changed nothing set it aside, without a second repair of that commit", async (t) => {
		const { shop, pull } = await inReview(t);
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
		shop.comment(pull, OWNER, ANSWERED, "thread-1");
		await shop.finish("ship", 12);
		assert.equal(startIn(await shop.tick("review")).head, HEAD_1);
		shop.setChecks(pull, "FAILURE");
		await shop.finish("review", 12, PASS);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).whyAside, "Its repair left the commit as it was: its checks fail.");
	});

	it("while a repair works that only answers set it aside, without a second repair of that commit", async (t) => {
		const { shop, pull } = await inRepair(t);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.finish("ship", 12, { answers: ANSWERS })), []);
		assert.equal(
			shop.item(12).whyAside,
			"Its repair left the commit as it was. All that was found is answered, but its checks turned red while it worked.",
		);
	});

	it("leave a repair that answered nothing to be tried again", async (t) => {
		const { shop, pull } = await inRepair(t);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(startIn(await shop.finish("ship", 12)).facts.problems, RED);
	});

	it("before the repair began leave a repair that only answers to be tried again", async (t) => {
		const { shop, pull } = await inReview(t);
		shop.setChecks(pull, "FAILURE");
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");

		assert.deepEqual(startIn(await shop.finish("ship", 12, { answers: ANSWERS })).facts.problems, RED);
	});
});

/** The check turns red after a repair which only answered. The review that would follow hasn't begun. */
const NOTHING_SAID_SINCE = "Its repair left the commit as it was: its checks fail";

describe("what is said after a repair that only answered", () => {
	it("says nothing of a review that never ran", async (t) => {
		const { shop, pull } = await inRepair(t);
		await shop.finish("ship", 12, { answers: ANSWERS });
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).whyAside, `${NOTHING_SAID_SINCE}, comments on it are still open.`);
	});

	it("says nothing of a review that passed, also where a rule holds it back", async (t) => {
		const { shop, pull } = await inRepair(t);
		await shop.finish("ship", 12, { answers: ANSWERS });
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "FAILURE");
		pull.mergeStateStatus = "BLOCKED";

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).whyAside, `${NOTHING_SAID_SINCE}, a rule of the repository holds it back.`);
	});

	it("says that the review wants the same again where it does, a red check or not", async (t) => {
		const { shop, pull } = await inRepair(t);
		await shop.finish("ship", 12, { answers: ANSWERS });
		await shop.tick("review");
		shop.setChecks(pull, "FAILURE");
		await shop.finish("review", 12, CHANGES);

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(
			shop.item(12).whyAside,
			"Its repair left the commit as it was, and the review wants the same again: its checks fail, " +
				"comments on it are still open.",
		);
	});

	it("starts no second repair where the review after it first ended without a verdict", async (t) => {
		const { shop, pull } = await inRepair(t);
		await shop.finish("ship", 12, { answers: ANSWERS });
		await shop.tick("review");
		await shop.finish("review", 12);
		await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).whyAside, `${NOTHING_SAID_SINCE}.`);
	});
});

describe("findings while the checks run", () => {
	it("are repaired at once, and the agent is told which checks run", async (t) => {
		const { shop } = await inReview(t);
		await shop.finish("review", 12, CHANGES);

		const start = startIn(await shop.tick("ship"));

		assert.deepEqual([start.task, start.facts.running_checks, start.facts.problems], ["ship", [CHECK], []]);
		assert.match(JSON.stringify(start.facts.findings), /An empty cart costs €-5\.00\./);
	});

	it("count a check that runs once more after it was cancelled as running", async (t) => {
		const { shop, pull } = await inReview(t);
		await shop.finish("review", 12, CHANGES);
		withChecks(pull, "FAILURE", checkNamed("test", "CANCELLED", 5));
		shop.rest["actions/runs/5"] = { status: "completed", run_attempt: 1 };
		shop.rest["actions/runs/5/rerun-failed-jobs"] = {};

		const start = startIn(await shop.tick("ship"));

		assert.deepEqual([start.facts.running_checks, start.facts.problems], [[CHECK], []]);
	});
});

describe("a repair that only started a check again, whose machine was lost", () => {
	const SAID = "“test” lost its machine. Its run is started once more.";

	/** #12 passed its review, then its check broke off. GitHub shows the run that the repair started as running. */
	async function startedAgain(test: TestContext) {
		const { shop, pull } = await inReview(test);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "FAILURE");
		assert.equal(startIn(await shop.tick("ship")).task, "ship");
		shop.setChecks(pull, "PENDING");
		assert.deepEqual(kinds(await shop.finish("ship", 12, { answers: [{ thread: null, text: SAID }] })), []);
		assert.match(JSON.stringify(pull.comments.nodes), /lost its machine/);
		return { shop, pull };
	}

	it("gets no second one and no question, and is merged once the check is green", async (t) => {
		const { shop, pull } = await startedAgain(t);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		// The review that follows every repair begins meanwhile.
		assert.equal(startIn(await shop.tick("review")).task, "review");
		assert.deepEqual(kinds(await shop.finish("review", 12, PASS)), []);
		assert.deepEqual(kinds(await shop.tick("ship")), []);

		shop.setChecks(pull, "SUCCESS");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.deepEqual(mergesOf(shop), [HEAD_1]);
	});

	it("is set aside when that check fails again, with no agent at once and no question", async (t) => {
		const { shop, pull } = await startedAgain(t);
		shop.setChecks(pull, "FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(12).state, "aside");
	});
});

describe("a merge", () => {
	for (const merge of ["ask", "by-itself"] as const)
		it(`follows a review that was done before its checks turned green, with “${merge}”`, async (t) => {
			const { shop, pull } = await inReview(t);
			shop.settings = { ...shop.settings, merge };
			await shop.finish("review", 12, PASS);
			assert.equal(shop.item(12).note, "The review passed. Not merged yet: its checks still run.");
			assert.deepEqual(kinds(await shop.tick("ship")), []);
			assert.deepEqual(mergesOf(shop), []);

			shop.setChecks(pull, "SUCCESS");

			assert.deepEqual(kinds(await shop.tick("ship")), merge === "ask" ? ["ask"] : []);
			assert.deepEqual(mergesOf(shop), merge === "ask" ? [] : [HEAD_1]);
		});

	it("never takes green checks of one commit with the pass of another", async (t) => {
		const { shop, pull } = await inReview(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.finish("review", 12, PASS);
		shop.push(pull);

		await shop.tick("ship");

		assert.deepEqual([mergesOf(shop), shop.item(12).state, shop.item(12).head], [[], "found", HEAD_2]);
	});
});

describe("while a workflow of the commit isn't done, whatever the sum of its checks says", () => {
	/** Reviewed at once; GitHub knows of no check, and of these workflows. */
	async function passedAtOnce(test: TestContext, ...workflows: PlayedSuite[]) {
		const shop = new Shop(test);
		const pull = shop.addPull();
		shop.setChecks(pull, null);
		withWorkflows(pull, ...workflows);
		shop.minutesATick = 1;
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		return { shop, pull };
	}

	it("no card asks right after a push, and the Board says why", async (t) => {
		const { shop } = await passedAtOnce(t, QUEUED);

		assert.equal(shop.item(12).note, "The review passed. Not merged yet: its checks still run.");
		assert.deepEqual(kinds(await shop.tick("ship")), []);
	});

	it("a card asks at once where there is no workflow", async (t) => {
		const { shop } = await passedAtOnce(t);

		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /No check has run on it/);
	});

	it("“By itself” merges nothing before the job that needs another one has ended", async (t) => {
		const { shop, pull } = await inReview(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.finish("review", 12, PASS);
		shop.setChecks(pull, "SUCCESS");
		withWorkflows(pull, { ...QUEUED, status: "IN_PROGRESS" });

		await shop.tick("ship");
		assert.deepEqual(mergesOf(shop), []);

		withWorkflows(pull, { ...QUEUED, status: "COMPLETED" });
		await shop.tick("ship");
		assert.deepEqual(mergesOf(shop), [HEAD_1]);
	});
});

describe("what waits for green checks for safety's sake", () => {
	const WAITS = "Waits until its checks are done.";

	it("is an outsider's pull request, before the question and after the yes", async (t) => {
		const fork = { ...by(OUTSIDER), isCrossRepository: true, headRepositoryOwner: { login: OUTSIDER } };
		const { shop, pull } = running(t, fork);
		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).note, WAITS);

		shop.setChecks(pull, "SUCCESS");
		assert.deepEqual(kinds(await shop.tick("review")), ["ask"]);
		shop.setChecks(pull, "PENDING");
		assert.deepEqual(kinds(await shop.answer("review", 12, "outsider", "Yes, go ahead")), []);
		assert.equal(shop.item(12).note, WAITS);
	});

	for (const where of ["a public", "a private"])
		it(`is an update by Dependabot in ${where} repository`, async (t) => {
			const author = { __typename: "Bot", login: "dependabot" };
			const { shop, pull } = running(t, { author, headRefName: "dependabot/npm/left-pad-2" });
			shop.repository.isPrivate = where === "a private";
			shop.files.set(12, [{ filename: "package-lock.json", status: "modified", patch: "@@ -1 +1 @@\n-1\n+2" }]);

			assert.deepEqual(kinds(await shop.tick("review")), []);
			assert.equal(shop.item(12).note, WAITS);

			shop.setChecks(pull, "SUCCESS");
			assert.deepEqual(kinds(await shop.tick("review")), [where === "a private" ? "start" : "ask"]);
		});
});
