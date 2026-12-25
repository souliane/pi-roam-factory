// The second look on a real server: its session has a tool and an instruction of its own.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { issue, nothing, resultsOf, SHOP, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

it("is a session of Reviewing that reports what it found, once its verdict fits", async () => {
	const tool = "souliane__factory__second_review__report";
	const finding = { text: "Two clicks pay twice.", blocking: true, file: "src/pay.py", line: 3 };
	const said = { verdict: "changes", summary: "A voucher counts twice.", findings: [finding] };
	const report = { ...said, checks: [{ id: 1, less: false, why: "test/pay.test.ts catches it." }] };
	const factory = await world.factory([
		{ tool, input: { ...report, verdict: "pass" } },
		{ tool, input: said },
		{ tool, input: report },
		"Done.",
	]);
	const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "second-look", head: "c1" });
	const begin = start(pull, {
		task: "second",
		title: "Look again at #12",
		folder: world.clones,
		facts: { sensitive: ["src/pay.py"], weakened: [{ id: 1, what: "It has 1 fewer test." }] },
	});
	world.says({ answer: { ...nothing, items: [pull], actions: [begin] } }, { answer: { ...nothing, items: [pull] } });
	await world.only(factory, "review");

	const [run] = (await world.told(1)) as { task: string; report: unknown }[];
	assert.deepEqual([run!.task, run!.report], ["second", report]);
	const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.review !== null);
	assert.equal(line!.building, null);
	const entries = await world.transcript(line!.review!, "all reports", (now) => resultsOf(now).length === 3);
	assert.match(
		resultsOf(entries)[0]!,
		/a finding is `blocking`, or `tells` names something: the verdict is `changes`/,
	);
	assert.match(resultsOf(entries)[1]!, /say in `checks` for each `id` of the facts' `weakened`.*: 1\./);
	assert.match(entries.map(textOf).join("\n"), /# A second look[\s\S]*src\/pay\.py/);
});
