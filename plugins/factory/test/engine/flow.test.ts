// What holds for the whole table, whatever its rows say.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { always, itsPullIsOpen } from "../../engine/case.ts";
import { pull, work } from "../../engine/flow.generated.ts";
import { CARDS, type Event, PULL, type Row, TASKS, WORK } from "../../engine/flow.ts";
import { flowAsMarkdown, flowInShort, wordsOf } from "../../engine/flow-text.ts";
import { DONE, type State } from "../../engine/shapes.ts";

function statesOf(table: readonly Row[]): ReadonlySet<State> {
	return new Set(table.flatMap(({ from, to }) => [...from, to]));
}

function leaves(table: readonly Row[], state: State, when: Event): boolean {
	return table.some((row) => row.from.includes(state) && row.when === when && row.only === always);
}

for (const [name, table] of [
	["an issue or a ticket", WORK],
	["a pull request", PULL],
] as const)
	describe(`the table for ${name}`, () => {
		const states = [...statesOf(table)];

		it("has a way out of every state that isn't done", () => {
			const stuckIn = states.filter((state) => !table.some(({ from, to }) => from.includes(state) && to !== state));
			assert.deepEqual(
				stuckIn.filter((state) => !DONE.includes(state)),
				[],
			);
		});

		it("reaches every state from found", () => {
			const reached = new Set<State>(["found"]);
			for (const _ of states)
				for (const { from, to } of table) if (from.some((state) => reached.has(state))) reached.add(to);
			assert.deepEqual(reached, new Set(states));
		});

		it("lets GitHub close everything that isn't merged or closed", () => {
			const open = states.filter((state) => state !== "merged" && state !== "closed");
			assert.deepEqual(
				open.filter((state) => !leaves(table, state, "closed or taken back")),
				[],
			);
		});

		it("asks a person exactly where one is waited for, and takes a yes and a no there", () => {
			for (const { to, and = [] } of table) assert.equal(and.includes("ask a person"), CARDS[to] !== undefined, to);
			for (const state of states.filter((each) => CARDS[each])) {
				assert.ok(leaves(table, state, "a person says yes"), state);
				assert.ok(leaves(table, state, "a person says no"), state);
			}
		});

		it("starts a session exactly where one works, and goes on after every end of it", () => {
			for (const { to, and = [] } of table)
				assert.equal(and.includes("start a session"), TASKS[to] !== undefined, to);
			for (const state of states.filter((each) => TASKS[each]))
				assert.ok(leaves(table, state, "the session ended"), state);
		});

		it("leads no event round in a circle", () => {
			// Its pull request can't be open and gone at once.
			const rows = table.filter(({ only }) => only !== itsPullIsOpen);
			for (const event of new Set(rows.map(({ when }) => when))) {
				let steps = rows
					.filter(({ when }) => when === event)
					.flatMap(({ from, to }) => from.filter((state) => state !== to).map((state) => ({ state, to })));
				for (const _ of states) steps = steps.filter(({ to }) => steps.some(({ state }) => state === to));
				assert.deepEqual(steps, [], event);
			}
		});
	});

describe("the table for a pull request", () => {
	it("reaches ready only by a passed review of this commit, or back from a merge", () => {
		const ways = PULL.filter(({ to }) => to === "ready").map(({ from, only }) => `${from}: ${only.name}`);
		assert.deepEqual(ways, [
			"reviewing: theReviewPassed",
			"asked-to-merge: itMayNotBeMerged",
			"merging: always",
			"merging: triesAreLeft",
			"stuck: itPassedAndTheOwnerKnows",
		]);
	});

	it("merges only from ready or its card", () => {
		assert.deepEqual(
			PULL.filter(({ to }) => to === "merging").flatMap(({ from }) => from),
			["ready", "asked-to-merge"],
		);
	});
});

function asData(table: readonly Row[]) {
	return table.map(({ from, when, only, to, and = [] }) => ({ from, when, only: wordsOf(only), to, and }));
}

it("engine/README.md says of each file what is in it, and names none that is gone", () => {
	const engine = new URL("../../engine/", import.meta.url);
	const readme = readFileSync(new URL("README.md", engine), "utf8");
	const named = new Set([...readme.matchAll(/`((?!\S*\.test\.)[a-z.-]+\.ts)`/g)].map(([, name]) => name));
	assert.deepEqual(named, new Set(readdirSync(engine).filter((name) => name.endsWith(".ts"))));
});

it("engine/README.md, docs/blueprint.md and the data for the page show the table as it is", () => {
	const readme = readFileSync(new URL("../../engine/README.md", import.meta.url), "utf8");
	assert.ok(readme.includes(flowAsMarkdown()), "Run `npm run flow` to write the table into engine/README.md");
	const blueprint = readFileSync(new URL("../../../../docs/blueprint.md", import.meta.url), "utf8");
	assert.ok(blueprint.includes(flowInShort()), "Run `npm run flow` to write the steps into docs/blueprint.md");
	assert.deepEqual({ work, pull }, JSON.parse(JSON.stringify({ work: asData(WORK), pull: asData(PULL) })));
});

/** What the engine reads a `name` of: data. A function's or a class's own name is another one in a build. */
const NAMED = ["github", "repository", "file", "seen.repository", "#github", "#seen.repository"];

it("the engine reads no name of a function or a class", () => {
	const folder = new URL("../../engine/", import.meta.url);
	const read = readdirSync(folder)
		.filter((file) => file.endsWith(".ts") && file !== "flow-text.ts")
		.flatMap((file) => [...readFileSync(new URL(file, folder), "utf8").matchAll(/([\w#.]+)\.name\b/g)])
		.map(([, of = ""]) => of.replace(/^this\./, ""));
	assert.deepEqual(
		read.filter((of) => !NAMED.includes(of) && of !== "user"),
		[],
	);
});
