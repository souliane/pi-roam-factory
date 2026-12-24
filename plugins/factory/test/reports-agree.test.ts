// What a session's tool takes is what the engine reads: a report goes from one to the other without a word lost.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkValue, type SessionId } from "@earendil-works/pi-roam/v1";
import { builtIn, repliesIn, verdictIn } from "../engine/reports.ts";
import type { Run } from "../engine/shapes.ts";
import { engineRun } from "../engine-run.ts";
import { Answers, PullRequest, RepairReport, ReviewReport } from "../reports.ts";
import { judgedIn } from "../session-facts.ts";
import type { SessionLine } from "../tables.ts";
import { missingIn } from "../verdict.ts";
import { issue } from "./kit.ts";
import { sessionLine } from "./rows.ts";

const run = (task: Run["task"], report: unknown): Run =>
	engineRun(sessionLine({ key: "k", task, head: "h", ended: "finished", report: JSON.stringify(report) }));

describe("a report", () => {
	it("of a review reaches the engine with its proof, its reasons and what is private", () => {
		const facts = JSON.stringify({ outsider: false, weakened: [{ id: 1, what: "It silences a check at a.py:3" }] });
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
		const change = judgedIn({ facts });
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

	it("of a review says which earlier mistake one of its findings is again", () => {
		const finding = { text: "Rounded twice.", blocking: true };
		const findings = [{ ...finding, again: "12-1111111-1" }, finding];
		const report = { verdict: "changes", summary: "One thing.", findings, asked: [] };
		assert.equal(checkValue(ReviewReport, report), undefined);
		const read = verdictIn(run("review", report), issue({ head: "h" }), false);
		assert.ok("value" in read, JSON.stringify(read));
		assert.deepEqual(
			read.value.findings.map(({ again }) => again),
			["12-1111111-1", null],
		);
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
		const report = { answers, description: "Adds a gift card." };
		assert.equal(checkValue(RepairReport, report), undefined);
		assert.notEqual(checkValue(RepairReport, { answers }), undefined, "a session always says how the text stands");
		assert.deepEqual(run("ship", report).report, report);
		const renamed = { ...report, title: "Add a gift card" };
		assert.equal(checkValue(RepairReport, renamed), undefined);
		assert.deepEqual(run("ship", renamed).report, renamed);
		assert.notEqual(checkValue(RepairReport, { ...report, title: "Two\nlines" }), undefined);
	});

	it("of a review that never began says that only its own setup fails: for a pull request of ours, and no other way", () => {
		const works = { on: "main", isDefault: true, isMissing: true };
		const said = (change: Partial<SessionLine>, isOurs = true) => {
			const facts = JSON.stringify({ is_ours: isOurs, setup: { log: "/l", failed: "No.", works } });
			const line = { task: "review", ended: "failed", session: "" as SessionId, facts, ...change } as const;
			return engineRun(sessionLine(line)).setupFails;
		};
		assert.match(said({}) ?? "", /merge main into it first\.$/);
		assert.equal(
			said({}, false),
			undefined,
			"somebody else's is reviewed: its session wasn't made for another reason",
		);
		assert.equal(said({ ended: "stopped" }), undefined, "a person stopped it");
		assert.equal(said({ session: "s1" as SessionId }), undefined, "it began");
	});

	it("of a repair says whether the setup worked in its folder", () => {
		const works = (setup: object) =>
			engineRun(sessionLine({ task: "ship", facts: JSON.stringify({ setup }) })).setupWorks;
		assert.deepEqual([works({ log: "/l" }), works({ log: "/l", failed: "No." })], [true, undefined]);
	});
});
