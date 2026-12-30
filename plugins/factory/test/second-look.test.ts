// The second look on a real server: its session has a tool and an instruction of its own.
import assert from "node:assert/strict";
import { it } from "node:test";
import { issue, nothing, resultsOf, SHOP, start, textOf, type World, worldForEach } from "./kit.ts";

let world: World;
worldForEach((opened) => {
	world = opened;
});

const tool = "souliane__factory__second_review__report";

/** A second look at #12 whose agent hands in each of `reports`, on what `facts` say of it. */
async function lookingAgain(facts: Record<string, unknown>, reports: readonly object[]) {
	const factory = await world.factory([...reports.map((input) => ({ tool, input: { ...input } })), "Done."]);
	const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "second-look", head: "c1" });
	const begin = start(pull, { task: "second", title: "Look again at #12", folder: world.clones, facts });
	world.says({ answer: { ...nothing, items: [pull], actions: [begin] } }, { answer: { ...nothing, items: [pull] } });
	await world.only(factory, "review");
	const [run] = (await world.told(1)) as { task: string; report: unknown }[];
	return { factory, run: run! };
}

/** All that stands in the second look's session: what it was told, and what came of its reports. */
async function sessionOf(factory: Awaited<ReturnType<World["factory"]>>, reports: number) {
	const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.review !== null);
	const entries = await world.transcript(line!.review!, "all reports", (now) => resultsOf(now).length === reports);
	return { line: line!, entries, text: entries.map(textOf).join("\n") };
}

it("is a session of Reviewing that reports what it found, once its verdict fits", async () => {
	const finding = { text: "Two clicks pay twice.", blocking: true, file: "src/pay.py", line: 3 };
	const said = { verdict: "changes", summary: "A voucher counts twice.", findings: [finding] };
	const report = { ...said, checks: [{ id: 1, less: false, why: "test/pay.test.ts catches it." }] };
	const facts = { sensitive: ["src/pay.py"], weakened: [{ id: 1, what: "It has 1 fewer test." }] };
	const { factory, run } = await lookingAgain(facts, [{ ...report, verdict: "pass" }, said, report]);

	assert.deepEqual([run.task, run.report], ["second", report]);
	const { line, entries, text } = await sessionOf(factory, 3);
	assert.equal(line.building, null);
	assert.match(
		resultsOf(entries)[0]!,
		/a finding is `blocking`, or `tells` names something: the verdict is `changes`/,
	);
	assert.match(resultsOf(entries)[1]!, /say in `checks` for each `id` of the facts' `weakened`.*: 1\./);
	assert.match(text, /# A second look[\s\S]*src\/pay\.py/);
	// No issue and no ticket: nothing to quote.
	assert.doesNotMatch(text, /takes away isn't lost|`words`|<!--/);
});

it("takes the words of the task for a test that goes, and tells the engine what was found in the facts", async () => {
	const order = "Vouchers are no longer taken.";
	const why = "All are about vouchers.";
	const quoted = { less: false, why, words: order, where: "the issue" };
	const facts = {
		issues: [{ number: 7, body: order }],
		weakened: [
			{ id: 1, what: "test/a.test.ts has 1 fewer test." },
			{ id: 2, what: "It changes the rules in AGENTS.md." },
		],
	};
	const said = { verdict: "pass", summary: "Fine.", findings: [] };
	const checks = [1, 2].map((id) => ({ id, ...quoted }));

	const { factory, run } = await lookingAgain(facts, [{ ...said, checks }]);

	const { text } = await sessionOf(factory, 1);
	assert.match(text, /takes away isn't lost[\s\S]*- `words` and `where`/);
	assert.doesNotMatch(text, /<!--/);
	const named = `test/a.test.ts has 1 fewer test: “${order}” in the issue`;
	assert.deepEqual(run.report, {
		...said,
		summary: `Fine.\n\nNo longer tested, since the task takes it away: ${named}`,
		checks: [
			{ id: 1, less: false, why },
			{ id: 2, less: true, why: `A task's words settle tests alone. ${why}` },
		],
	});
});
