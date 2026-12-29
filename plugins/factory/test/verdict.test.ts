// A review's "pass" that lacks a check is not taken, and the refusal says what is missing.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { verdictIn } from "../engine/reports.ts";
import type { Run } from "../engine/shapes.ts";
import type { ReviewReport } from "../reports.ts";
import { missingIn, missingInSecond, withOthers } from "../verdict.ts";

const done = { what: "A gift card", done: true, how: "test_gift_card" };
const pass: ReviewReport = {
	verdict: "pass",
	summary: "Fine.",
	findings: [],
	asked: [done],
	proof: [{ test: "test_gift_card", fails_without: true }],
};
const { proof: _proof, ...unproved } = pass;
const guard = { test: "test_limit", fails_without: false, guards: "A basket of 100 still works." };
const own = {
	nothingWasRun: false,
	isVisible: false,
	hasPageScript: false,
	weakened: [],
	shown: null,
	isReadFirst: false,
};
const outsiders = {
	nothingWasRun: true,
	isVisible: false,
	hasPageScript: false,
	weakened: [],
	shown: { isWhole: true, files: [] },
	isReadFirst: false,
};
const weaker = {
	nothingWasRun: false,
	isVisible: false,
	hasPageScript: false,
	weakened: [1, 2],
	shown: null,
	isReadFirst: false,
};
const blocking = { text: "It crashes.", blocking: true };

describe("what a pull request says of how others do it", () => {
	it("is left out where its agent didn't look, however the answer begins", () => {
		for (const others of [
			"not looked",
			"Not looked, since it is one more list.",
			"NOT LOOKED: one more item.",
			"  \n Not  looked: one more item.",
			'"Not looked: one more item."',
			"'Not looked', since it is a fault.",
			"“ Not looked, since it is a text.”",
			"„Not looked, since it is a text.“",
			"«Not looked», since it is a text.",
		])
			assert.equal(withOthers("Adds it.\n", others), "Adds it.", others);
	});

	it("stands under a heading of its own where there is something to read in it", () => {
		for (const others of [
			"Saleor (https://example.com/a) signs with a key a shop: taken. Medusa (https://example.com/b) doesn't: left.",
			"Opened https://example.com/a: a key a shop, taken. Not looked further.",
			"Nothing fits: https://example.com/a needs a service of its own.",
			"Notes, not looked up elsewhere, of https://example.com/a.",
		])
			assert.equal(withOthers("Adds it.\n", ` ${others}\n`), `Adds it.\n\n## How others do it\n\n${others}`);
	});
});

describe("a review's report", () => {
	it("is taken whole or refused with what it lacks", (t) => {
		t.assert.snapshot({
			"a pass with both checks": missingIn(pass, own) ?? null,
			"a reason instead of a proof": missingIn({ ...unproved, no_proof: "Only words." }, own) ?? null,
			"nothing asked": missingIn({ ...pass, asked: [] }, own),
			"something asked not done": missingIn(
				{ ...pass, asked: [done, { ...done, what: "A test", done: false }] },
				own,
			),
			"no proof": missingIn(unproved, own),
			"an empty proof": missingIn({ ...pass, proof: [] }, own),
			"a test that passes without the change": missingIn(
				{ ...pass, proof: [...pass.proof!, { test: "test_old", fails_without: false }] },
				own,
			),
			"a test that passes without the change and says what it holds":
				missingIn({ ...pass, proof: [...pass.proof!, guard] }, own) ?? null,
			"only tests that pass without the change": missingIn({ ...pass, proof: [guard] }, own),
			"a pass with something blocking": missingIn({ ...pass, findings: [blocking] }, own),
			"changes with nothing blocking": missingIn({ ...pass, verdict: "changes" }, own),
			"changes, nothing else said":
				missingIn({ ...unproved, verdict: "changes", findings: [blocking], asked: [] }, own) ?? null,
			"a weaker check without a reason": missingIn(
				{ ...pass, weakened: [{ id: 1, reason: "It was wrong." }] },
				weaker,
			),
			"every weaker check with a reason":
				missingIn({ ...pass, weakened: [1, 2].map((id) => ({ id, reason: "It was wrong." })) }, weaker) ?? null,
			"pages without the factory's own check": missingIn(
				{ ...pass, seen: [{ page: "/basket", what: "The price", width: 390, after: "after.png" }] },
				{ ...own, isVisible: true, hasPageScript: true },
			),
			"a visible change nobody looked at": missingIn(pass, { ...own, isVisible: true }),
			"a visible change with a reason instead of a look":
				missingIn({ ...pass, not_seen: "Only a comment in the page." }, { ...own, isVisible: true }) ?? null,
			"what only a person can do, as if it blocked": missingIn(
				{ ...pass, verdict: "changes", findings: [{ ...blocking, for_person: true }] },
				own,
			),
			"an outsider's change without proof": missingIn(unproved, outsiders) ?? null,
			"an outsider's change, nothing asked": missingIn({ ...unproved, asked: [] }, outsiders),
		});
	});
});

describe("a review of what isn't public yet", () => {
	const first = { ...own, isReadFirst: true };
	const nothing = { owner: [], examples: [], weakness: [], unread: [] };
	const found = { what: "The name of a customer.", file: "test/shop.test.ts", line: 3 };

	it("says what the change would tell the world before it passes", () => {
		assert.match(missingIn(pass, first) ?? "", /say in `tells` what a stranger would learn/);
		assert.equal(missingIn({ ...pass, tells: nothing }, first), undefined);
		assert.equal(missingIn(pass, own), undefined, "what is public already isn't asked about");
	});

	for (const kind of ["owner", "examples", "weakness", "unread"] as const)
		it(`never passes with something under \`${kind}\`, which is a finding for its repair`, () => {
			const tells = { ...nothing, [kind]: [found] };
			assert.match(missingIn({ ...pass, tells }, first) ?? "", /the verdict is `changes`/);
			const report = { ...pass, verdict: "changes" as const, tells };
			assert.equal(missingIn(report, first), undefined);

			const run = { key: "k", task: "review", head: "h", ended: "finished", report } as unknown as Run;
			const about = { head: "h", weakened: [], visible: [] };
			const read = verdictIn(run, about, { isReadFirst: true });
			const [finding] = read.fault === undefined ? read.value.findings : [];
			assert.match(finding?.text ?? "", /: The name of a customer\.$/);
			assert.deepEqual([finding?.blocking, finding?.file, finding?.line], [true, found.file, found.line]);
		});

	it("counts for nothing in the engine either when it says none of it", () => {
		const run = { key: "k", task: "review", head: "h", ended: "finished", report: pass } as unknown as Run;
		const about = { head: "h", weakened: [], visible: [] };
		assert.match(
			verdictIn(run, about, { isReadFirst: true }).fault ?? "",
			/doesn't say what the change would tell the world/,
		);
		assert.equal(verdictIn(run, about).fault, undefined);
	});
});

it("a private finding says whether a key got out, in each kind of review", () => {
	const finding = { text: "Anybody can read it.", blocking: true, private: true };
	const judged = {
		nothingWasRun: false,
		isVisible: false,
		weakened: [],
		shown: null,
		hasPageScript: false,
		isReadFirst: false,
	};
	const said = { verdict: "changes" as const, summary: "One.", asked: [] };
	const missing = (change: { key_got_out?: boolean }) => {
		const report = { ...said, findings: [{ ...finding, ...change }] };
		return [missingIn(report, judged), missingInSecond(report, [])];
	};
	for (const each of missing({}))
		assert.match(each ?? "", /say in `key_got_out` .*so that somebody has to replace it: "Anybody can read it\."/);
	for (const key_got_out of [true, false]) assert.deepEqual(missing({ key_got_out }), [undefined, undefined]);
});
