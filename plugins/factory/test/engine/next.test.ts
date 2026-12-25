// Which loops look again by themselves after a tick, and in how long.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { goesOn } from "../../engine/next.ts";
import type { Item, State, Step } from "../../engine/shapes.ts";
import { tick } from "../../engine/tick.ts";
import { HEAD_2 } from "./played-github.ts";
import { ITEM } from "./samples.ts";
import { CHANGES, kinds, Shop } from "./shop.ts";

const item = (state: State, kind: Item["kind"] = "pull"): Item => ({ ...ITEM, key: `${kind} ${state}`, kind, state });

function step(to: State, when = "the session ended"): Step {
	return { key: "work", from: "found", to, when, only: "", by: "factory", note: "" };
}

function outcome(items: readonly Item[], steps: readonly Step[], heard = 0) {
	const { loops, inMs } = goesOn("code", { items, steps }, heard);
	return [[...loops].sort((a, b) => a.localeCompare(b)), inMs];
}

describe("after a tick", () => {
	it("nothing looks where nothing moved, or only to a session or a card", () => {
		const waiting = [item("found", "issue"), item("ready")];
		assert.deepEqual(outcome(waiting, []), [[], 0]);
		const taken = (
			["building", "reviewing", "second-look", "fixing", "asked", "asked-to-merge", "stuck"] as const
		).map((to) => step(to));
		assert.deepEqual(outcome(waiting, taken), [[], 0]);
	});

	it("the loop looks that can take each piece of work on", () => {
		const moved = [step("merged")];
		assert.deepEqual(outcome([item("found", "issue")], moved), [["code"], 0]);
		assert.deepEqual(outcome([item("found", "ticket"), item("found", "main")], moved), [["code"], 0]);
		assert.deepEqual(outcome([item("found")], moved), [["review", "ship"], 0]);
		assert.deepEqual(outcome([item("findings"), item("ready")], moved), [["ship"], 0]);
		const elsewhere = (["building", "asked", "stuck", "declined", "merged", "closed"] as const).map((state) =>
			item(state),
		);
		assert.deepEqual(outcome([item("proposed", "issue"), item("ready", "issue"), ...elsewhere], moved), [[], 0]);
	});

	it("a session's end frees a place, whatever else moved", () => {
		assert.deepEqual(outcome([item("found", "issue"), item("found")], [], 1), [["code", "review", "ship"], 0]);
	});

	it("a pull request that was just opened is reviewed once GitHub had the time to start its checks", () => {
		assert.deepEqual(outcome([item("proposed", "issue")], [step("proposed")]), [["review"], 5000]);
	});

	it("a minute passes where GitHub isn't ready, and the loop that asked looks again", () => {
		const notYet = step("ready", "GitHub isn't ready for it yet");
		assert.deepEqual(outcome([item("ready")], [notYet]), [["code", "ship"], 60_000]);
	});

	it("a step out of a session's state frees a place, also where it leads to a card", () => {
		const refused = { ...step("stuck", "GitHub or git refused"), from: "building" as const };
		assert.deepEqual(outcome([item("found", "issue")], [refused]), [["code"], 0]);
	});
});

describe("after a tick of the shop", () => {
	it("Shipping looks where a review ends and the checks are red by then", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		await shop.tick("review");
		shop.push(pull, HEAD_2);
		shop.setChecks(pull, "FAILURE");
		assert.deepEqual(kinds(await shop.tick("ship")), [], "nobody repairs while it is reviewed");

		const ended = await shop.finish("review", 12, CHANGES);
		assert.ok(goesOn("review", ended, 1).loops.has("ship"));
		assert.deepEqual(kinds(await shop.tick("ship")), ["start"]);
	});

	it("Coding looks where a start was refused and another issue waits for its place", async (t) => {
		const shop = new Shop(t);
		// Ten work or wait at once in a repository, so the last of these has no place.
		shop.addIssue();
		shop.addWishes(10);
		shop.engine = (run, given, wait) =>
			tick(
				async (program) => {
					const line = program.args.join(" ");
					const isRefused = line.includes("worktree add") && line.includes("factory/7-");
					return isRefused ? { code: 128, stdout: "", stderr: "fatal: no space left" } : run(program);
				},
				given,
				wait,
			);
		const output = await shop.tick("code");
		assert.deepEqual([shop.item(7).state, shop.item(29).state], ["aside", "found"]);

		assert.ok(goesOn("code", output, 0).loops.has("code"));
		assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	});
});

describe("what isn't on GitHub yet", () => {
	const unsent = {
		commit: "c",
		before: null,
		base: "main",
		title: "",
		text: "",
		answers: [],
		found: [],
		at: "",
		asks: null,
		allowed: null,
		read: null,
	};

	for (const [state, loops] of [
		["built", ["review"]],
		["findings", ["ship"]],
		["reviewing", []],
	] as const)
		it(`is taken on at once by whoever comes next: ${state}`, () => {
			const items = [{ ...ITEM, state, unsent }];
			assert.deepEqual([...goesOn("code", { items, steps: [] }, 1).loops], loops);
		});
});

it("what waits in the line goes out once the one before it is merged", () => {
	const unsent = { commit: "c1" } as Item["unsent"];
	assert.deepEqual(outcome([{ ...item("ready", "issue"), unsent }], [step("merged", "merged on GitHub")]), [
		["ship"],
		0,
	]);
	assert.deepEqual(outcome([{ ...item("found", "issue"), unsent }], [step("merged", "merged on GitHub")]), [[], 0]);
});
