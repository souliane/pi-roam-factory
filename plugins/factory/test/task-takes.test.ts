// What the task itself takes away isn't lost: the second look hears of that where the task has a text to quote, it quotes
// it, the program finds the words there, and only then no person is asked about the tests that go.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { OPENED_BY_A_LOOP } from "../../loops/contract.ts";
import { forItsTask, keptSecond } from "../advice-written.ts";
import type { Ticket, TickOutput } from "../engine/shapes.ts";
import { engineRun } from "../engine-run.ts";
import { INSTRUCTIONS } from "../instructions.generated.ts";
import { nodes } from "./engine/played-github.ts";
import { kinds, PASS, Shop, startOf } from "./engine/shop.ts";
import { sessionLine } from "./rows.ts";

const ORDER = "Vouchers are no longer taken.";
const BODY = `The till changes.\n\n${ORDER}`;
const FEWER = "test/orders.test.ts has 3 fewer tests.";
const GONE = "No longer tested, since the task takes it away:";
const NOT_SAID = /^The task doesn't say so\. All three/;
const LOOKED = { verdict: "pass" as const, summary: "Nothing else is lost.", findings: [] };
const AS_BEFORE = { id: 1, less: false, why: "All three are about vouchers." };

type Checks = NonNullable<Parameters<typeof keptSecond>[1]["checks"]>;

function quote(where = "the issue", words = ORDER, id = 1) {
	return { ...AS_BEFORE, id, words, where };
}

/** What is kept of a second look that says `checks`, where `what` is the one thing that may check less. */
function kept(facts: object, checks: Checks = [quote()], what = FEWER) {
	const line = { facts: JSON.stringify({ weakened: [{ id: 1, what }], ...facts }) };
	return keptSecond(line, { ...LOOKED, checks });
}

const issues = (...bodies: readonly string[]) => ({ issues: bodies.map((body, i) => ({ number: 7 + i, body })) });

describe("a quote of the task", () => {
	it("settles a test that goes where it stands in an issue of the pull request, and the summary names it", () => {
		for (const [where, facts] of [
			["the issue", issues("Another wish.", BODY)],
			["The issue", { issues: [{ number: 7, title: ORDER, body: "See the title." }] }],
		] as const) {
			const report = kept(facts, [quote(where)]);
			assert.deepEqual(report.checks, [AS_BEFORE]);
			const named = `${FEWER.slice(0, -1)}: “${ORDER}” in the issue`;
			assert.equal(report.summary, `${LOOKED.summary}\n\n${GONE} ${named}`);
		}
		const deleted = kept(issues(BODY), [quote()], "It deletes the tests in test/vouchers.test.ts.");
		assert.match(deleted.summary, /It deletes the tests in test\/vouchers\.test\.ts: “Vouchers/);
	});

	it("of a ticket settles it too, and the summary has none of its words", () => {
		const report = kept({ issues: [], ticket: { title: "Till", text: BODY } }, [quote("the ticket")]);
		assert.deepEqual(report.checks, [AS_BEFORE]);
		assert.equal(report.summary, `${LOOKED.summary}\n\n${GONE} ${FEWER.slice(0, -1)}: the ticket says so`);
	});

	const its = { number: 12, title: ORDER, body: BODY };
	for (const [why, facts, check] of [
		["only the pull request's own title and text say it", { ...its, issues: [] }, quote()],
		["no issue is there, only the pull request", its, quote()],
		["a loop opened the issue", issues(`${OPENED_BY_A_LOOP}\n\n${BODY}`), quote()],
		["somebody without write access wrote it", { issues: [{ body: BODY, outsider: true }] }, quote()],
		["the issue stands there with its number alone", { issues: [{ number: 7 }] }, quote()],
		["the issue has a title and no text", { issues: [{ number: 7, title: ORDER, body: " " }] }, quote()],
		[
			"only an issue that may not be quoted says it",
			{ issues: [{ body: "Sell more." }, { body: BODY, outsider: true }] },
			quote(),
		],
		["nothing says it", issues("Sell vouchers."), quote()],
		["it has three words", issues("Vouchers are gone."), quote("the issue", "Vouchers are gone.")],
		["it is a piece of a sentence", issues(`From May on, ${ORDER}`), quote()],
		["`where` is something else", issues(BODY), quote("AGENTS.md")],
		["`where` is left out", issues(BODY), { ...AS_BEFORE, words: ORDER }],
		["no ticket is there", issues(BODY), quote("the ticket")],
	] as const)
		it(`settles nothing where ${why}`, () => {
			const report = kept(facts, [check]);
			assert.equal(report.checks?.[0]?.less, true);
			assert.match(report.checks?.[0]?.why ?? "", NOT_SAID);
			assert.equal(report.summary, LOOKED.summary);
		});

	it("settles tests alone, never a rule, a setting, a silenced check, or a test that is skipped or moved", () => {
		for (const what of [
			"It changes the rules in AGENTS.md.",
			"It changes the settings of the checks in tsconfig.json.",
			"It silences a check at src/till.ts:1: x = 1",
			"It skips or singles out a test at test/till.test.ts:1: it(",
			"It moves the tests in test/old.test.ts to src/old.ts, where they may not run.",
		]) {
			const report = kept(issues(BODY), [quote()], what);
			assert.equal(report.checks?.[0]?.less, true, what);
			assert.match(report.checks?.[0]?.why ?? "", /^A task's words settle tests alone\. All three/);
			assert.equal(report.summary, LOOKED.summary);
		}
	});

	it("is not asked of an entry without words, and takes nothing back where less is checked", () => {
		const whereAlone = { ...AS_BEFORE, where: "test/orders.test.ts" };
		for (const check of [
			AS_BEFORE,
			whereAlone,
			{ ...AS_BEFORE, words: "", where: "" },
			{ ...AS_BEFORE, less: true },
		]) {
			const report = kept(issues(BODY), [check], "It changes the rules in AGENTS.md.");
			assert.deepEqual(report.checks, [{ id: 1, less: check.less, why: AS_BEFORE.why }]);
			assert.equal(report.summary, LOOKED.summary);
		}
		const lost = kept(issues(BODY), [{ ...quote(), less: true }]);
		assert.deepEqual([lost.checks?.[0]?.less, lost.summary], [true, LOOKED.summary]);
	});

	it("goes by the first word on an entry, as the engine does", () => {
		const report = kept(issues(BODY), [{ ...AS_BEFORE, less: true }, quote()]);
		assert.deepEqual(report.checks, [{ ...AS_BEFORE, less: true }]);
		assert.equal(report.summary, LOOKED.summary);
	});

	it("is read with what the program adds to the longest report, and so is a report from before", () => {
		const read = (report: object) =>
			engineRun(sessionLine({ task: "second", ended: "finished", report: JSON.stringify(report) }));
		const why = "x".repeat(2000);
		const summary = "y".repeat(4000);
		const facts = JSON.stringify({ weakened: [{ id: 1, what: FEWER }], ...issues(BODY) });
		for (const check of [quote(), quote("the ticket")]) {
			const report = keptSecond({ facts }, { ...LOOKED, summary, checks: [{ ...check, why }] });
			assert.ok(report.summary.length > 4000 || report.checks![0]!.why.length > 2000);
			assert.deepEqual(read(report).report, report);
		}
		const before = { ...LOOKED, checks: [AS_BEFORE] };
		assert.deepEqual(read(before).report, before);
	});
});

describe("a second look", () => {
	const ofTests = (what: string) => ({ weakened: [{ id: 1, what }] });
	const gone = ofTests(FEWER);
	const deleted = ofTests("It deletes the tests in test/vouchers.test.ts.");
	const its = { number: 12, title: ORDER, body: BODY };
	const told = (facts: object) => forItsTask(INSTRUCTIONS.second!, { facts: JSON.stringify(facts) });
	const hears = (facts: object) => {
		const text = told(facts);
		assert.doesNotMatch(text, /<!--|-->/);
		const said = ["takes away isn't lost", "`words`", "`where`"].map((each) => text.includes(each));
		assert.equal(new Set(said).size, 1, "the paragraph and the words at the end come and go together");
		return said[0];
	};

	for (const [why, facts] of [
		["an issue with a text", { ...gone, ...issues(BODY) }],
		["a test file that goes whole", { ...deleted, ...issues(BODY) }],
		["a ticket", { ...gone, issues: [], ticket: { title: "Till", text: BODY } }],
		["two issues, one of them without a text", { ...gone, issues: [{ number: 6 }, { number: 7, body: BODY }] }],
		[
			"one entry of several about tests",
			{ weakened: [{ id: 2, what: "No test." }, ...gone.weakened], ...issues(BODY) },
		],
	] as const)
		it(`hears that the task settles tests that are gone with ${why}`, () => assert.equal(hears(facts), true));

	for (const [why, facts] of [
		["for no issue at all, only the pull request's own text", { ...gone, ...its, issues: [], ticket: null }],
		["where the facts name no issues, only the pull request", { ...gone, ...its }],
		["for an issue with its number alone", { ...gone, issues: [{ number: 7 }] }],
		["for an issue with a title and no text", { ...gone, issues: [{ number: 7, title: ORDER, body: "" }] }],
		["for an issue of somebody without write access", { ...gone, issues: [{ body: BODY, outsider: true }] }],
		["for an issue that a loop opened", { ...gone, ...issues(`${OPENED_BY_A_LOOP}\n\n${BODY}`) }],
		["for a rule in words alone", { ...ofTests("It changes the rules in AGENTS.md."), ...issues(BODY) }],
		[
			"for a setting alone",
			{ ...ofTests("It changes the settings of the checks in tsconfig.json."), ...issues(BODY) },
		],
		["where nothing may check less", issues(BODY)],
	] as const)
		it(`hears nothing of it ${why}`, () => assert.equal(hears(facts), false));
});

const CLOSES = { closingIssuesReferences: nodes({ number: 7, repository: { nameWithOwner: "acme/shop" } }) };
const THREE_GONE = {
	filename: "test/orders.test.ts",
	patch: '@@ -1,4 +1,1 @@\n-it("a", () => {});\n-it("b", () => {});\n-it("c", () => {});\n it("x", () => {});',
};
const RULES = { filename: "AGENTS.md", patch: "@@ -1 +0,0 @@\n-Take no voucher twice." };

type Case = {
	readonly files?: readonly { readonly filename: string; readonly patch: string }[];
	readonly issue?: string;
	readonly ticket?: Ticket;
	readonly body?: string;
};

/** #12 passed its review, and a second look says `checks` of what may check less. Then it may be shipped. */
async function lookedAt(
	test: TestContext,
	checks: Checks,
	{ files = [THREE_GONE], issue = BODY, ticket, body = "Closes #7" }: Case = {},
): Promise<{ readonly shop: Shop; readonly shipped: TickOutput; readonly review: string }> {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	if (ticket === undefined) shop.addIssue({ body: issue });
	else shop.tickets = [ticket];
	shop.addPull(ticket === undefined ? { ...CLOSES, body } : { headRefName: "factory/ticket-k3", body });
	shop.files.set(
		12,
		files.map((file) => ({ status: "modified", changes: 2, ...file })),
	);
	await shop.tick("review");
	const weakened = shop.item(12).weakened.map((_, i) => ({ id: i + 1, reason: "It is gone." }));
	await shop.finish("review", 12, { ...PASS, weakened });
	const { facts } = startOf(await shop.tick("review"));
	const report = keptSecond({ facts: JSON.stringify(facts) }, { ...LOOKED, checks });
	await shop.finish("review", 12, report);
	const review = shop.writes.map((write) => String(write.body)).findLast((text) => text.includes("A second look"));
	return { shop, shipped: await shop.tick("ship"), review: review ?? "" };
}

function cardIn({ actions }: TickOutput): string {
	const ask = actions.find((action) => action.type === "ask");
	assert.ok(ask, JSON.stringify(actions));
	return ask.text;
}

describe("a pull request whose task takes tests away", () => {
	it("is merged without a card, and its review names what is no longer tested", async (t) => {
		const { shop, shipped, review } = await lookedAt(t, [quote()]);
		assert.ok(!kinds(shipped).includes("ask"), JSON.stringify(shipped.actions));
		assert.equal(shop.pulls.get(12)?.ended, "merged");
		assert.ok(review.includes(`${GONE} test/orders.test.ts has 3 fewer tests: “${ORDER}” in the issue`), review);
	});

	it("says of a ticket only that it says so", async (t) => {
		const ticket = { key: "ticket:k3", title: "Till", text: `The biggest client pays in cash.\n\n${ORDER}` };
		const { shop, review } = await lookedAt(t, [quote("the ticket")], { ticket, body: "The till changes." });
		assert.equal(shop.pulls.get(12)?.ended, "merged");
		assert.ok(review.includes(`${GONE} test/orders.test.ts has 3 fewer tests: the ticket says so`), review);
		assert.doesNotMatch(review, /Vouchers|biggest client/);
	});

	it("brings a card where only the pull request's own text says it", async (t) => {
		const { shipped, review } = await lookedAt(t, [quote()], { issue: "Sell them.", body: `Closes #7\n\n${ORDER}` });
		assert.match(cardIn(shipped), /3 fewer tests\. A second agent: The task doesn't say so\./);
		assert.doesNotMatch(review, /No longer tested/);
	});

	it("needs no card where one entry is settled by the task and one by what still catches it", async (t) => {
		const caught = { id: 2, less: false, why: "test/total.test.ts catches it: I tried." };
		const { shop } = await lookedAt(t, [quote(), caught], { files: [THREE_GONE, RULES] });
		assert.equal(shop.pulls.get(12)?.ended, "merged");
	});

	it("brings a card that names the rule, which the same words don't settle", async (t) => {
		const { shipped, review } = await lookedAt(t, [quote(), quote("the issue", ORDER, 2)], {
			files: [THREE_GONE, RULES],
		});
		const card = cardIn(shipped);
		assert.match(card, /AGENTS\\?\.md\. A second agent: A task's words settle tests alone\./);
		assert.doesNotMatch(card, /fewer tests\\?\. A second agent/);
		assert.match(review, /No longer tested.*3 fewer tests/);
	});
});
