// What a session's tool takes is what the engine reads: a report goes from one to the other without a word lost.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { weakenedIn } from "../brief.ts";
import { builtIn, repliesIn, verdictIn } from "../engine/reports.ts";
import type { Run } from "../engine/shapes.ts";
import { engineRun } from "../engine-run.ts";
import { Answers, PullRequest, ReviewReport } from "../reports.ts";
import { missingIn } from "../verdict.ts";
import { issue } from "./kit.ts";
import { sessionLine } from "./rows.ts";

const run = (task: Run["task"], report: unknown): Run =>
	engineRun(sessionLine({ key: "k", task, head: "h", ended: "finished", report: JSON.stringify(report) }));

describe("a report", () => {
	it("of a review reaches the engine with its proof, its reasons and what is private", () => {
		const facts = JSON.stringify({ weakened: [{ id: 1, what: "It silences a check at a.py:3" }] });
		const bare = {
			verdict: "pass",
			summary: "Fine.",
			findings: [],
			asked: [{ what: "a", done: true, how: "b" }],
			proof: [
				{ test: "t", fails_without: true },
				{ test: "u", fails_without: false, guards: "The limit." },
			],
		} as const;
		const change = { nothingWasRun: false, isVisible: false, weakened: weakenedIn({ facts }), shown: null };
		assert.match(
			missingIn({ ...bare, findings: [], asked: [...bare.asked], proof: [...bare.proof] }, change)!,
			/weakens its own checks/,
		);
		const report = { ...bare, weakened: [{ id: 1, reason: "It is generated." }] };
		assert.equal(checkValue(ReviewReport, report), undefined);
		const about = issue({ head: "h", weakened: ["It silences a check at a.py:3"] });
		const read = verdictIn(run("review", report), about, false);
		assert.ok("value" in read, JSON.stringify(read));
		assert.deepEqual(read.value.reasons, ["It is generated."]);

		const told = {
			...bare,
			verdict: "changes",
			findings: [{ text: "It says too much.", blocking: true, private: true }],
		};
		assert.equal(checkValue(ReviewReport, told), undefined);
		const secret = verdictIn(run("review", told), issue({ head: "h" }), false);
		assert.ok("value" in secret && secret.value.findings[0]!.isPrivate);
	});

	it("of an earlier version that no longer fits is told as one that can't be read", () => {
		const { report, unreadable } = run("review", { verdict: "pass" });
		assert.equal(report, null);
		assert.match(unreadable ?? "", /^Its report can't be read: .+\.$/);
	});

	it("of a coding session and of a repair reaches it too", () => {
		const pull = { title: "Add a gift card", text: "As asked." };
		assert.equal(checkValue(PullRequest, pull), undefined);
		assert.deepEqual(builtIn(run("code", pull)), { kind: "pull request", ...pull });
		const answers = [
			{ thread: "T1", text: "Fixed." },
			{ thread: null, text: "Left as it is." },
		];
		assert.equal(checkValue(Answers, { answers }), undefined);
		assert.deepEqual(repliesIn(run("ship", { answers })), answers);
	});
});
