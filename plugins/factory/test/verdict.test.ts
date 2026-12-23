// A review's "pass" that lacks a check is not taken, and the refusal says what is missing.
import { describe, it } from "node:test";
import type { ReviewReport } from "../reports.ts";
import { missingIn } from "../verdict.ts";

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
const own = { nothingWasRun: false, isVisible: false, hasPageScript: false, weakened: [], shown: null };
const outsiders = {
	nothingWasRun: true,
	isVisible: false,
	hasPageScript: false,
	weakened: [],
	shown: { isWhole: true, files: [] },
};
const weaker = { nothingWasRun: false, isVisible: false, hasPageScript: false, weakened: [1, 2], shown: null };
const blocking = { text: "It crashes.", blocking: true };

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
