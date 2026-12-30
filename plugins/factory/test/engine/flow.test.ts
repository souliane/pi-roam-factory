// What holds for the whole table, whatever its rows say.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { always, itsPullIsOpen } from "../../engine/case.ts";
import { here, pull, work } from "../../engine/flow.generated.ts";
import { CARDS, type Event, PULL, type Row, TASKS, WORK } from "../../engine/flow.ts";
import { HERE } from "../../engine/flow-here.ts";
import { flowAsData, flowAsMarkdown, flowInShort, wordsOf } from "../../engine/flow-text.ts";
import { DONE, type State } from "../../engine/shapes.ts";

function statesOf(table: readonly Row[]): ReadonlySet<State> {
	return new Set(table.flatMap(({ from, to }) => [...from, to]));
}

function leaves(table: readonly Row[], state: State, when: Event): boolean {
	return table.some((row) => row.from.includes(state) && row.when === when && row.only === always);
}

/** In these a piece of work goes on in another table: once it is handed in, sent, or nothing of it is here any more. */
const GOES_ON: readonly string[] = ["built", "proposed", "found", "declined"];

for (const [name, table, first] of [
	["an issue or a ticket", WORK, "found"],
	["a pull request", PULL, "found"],
	["what isn't on GitHub yet", HERE, "built"],
] as const)
	describe(`the table for ${name}`, () => {
		const isElsewhere = (state: State) => (table === HERE ? GOES_ON.slice(1) : GOES_ON.slice(0, 1)).includes(state);
		const states = [...statesOf(table)];

		it("has a way out of every state that isn't done", () => {
			const stuckIn = states.filter((state) => !table.some(({ from, to }) => from.includes(state) && to !== state));
			assert.deepEqual(
				stuckIn.filter((state) => !(DONE.includes(state) || isElsewhere(state))),
				[],
			);
		});

		it("reaches every state from its first", () => {
			const reached = new Set<State>([first]);
			for (const _ of states)
				for (const { from, to } of table) if (from.some((state) => reached.has(state))) reached.add(to);
			assert.deepEqual(reached, new Set(states));
		});

		it("lets GitHub close everything that isn't merged or closed", () => {
			const open = states.filter((state) => state !== "merged" && state !== "closed" && !isElsewhere(state));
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

describe("the table for what isn't on GitHub yet", () => {
	it("sends only what a review passed, or what a person let go after one", () => {
		const ways = HERE.filter(({ and = [] }) => and.includes("send exactly this commit"));
		assert.deepEqual(
			ways.map(({ from, only }) => `${from}: ${only.name}`),
			[
				"reviewing,second-look: itIsNewAndPassedAndEverybodyCanReadIt",
				"ready: itIsExactlyWhatWasRead",
				"reviewing,second-look: theReviewPassed",
				"stuck: itIsNew",
				"stuck: always",
			],
		);
	});

	it("never posts a review, and opens a pull request only with what it sends", () => {
		const deeds = HERE.map(({ and = [] }) => and);
		assert.ok(deeds.every((and) => !and.includes("post the review")));
		assert.ok(
			deeds.every((and) => !and.includes("open the pull request") || and.includes("send exactly this commit")),
		);
	});
});

describe("the table for a pull request", () => {
	it("reaches ready only by a passed review of this commit, or back from a merge", () => {
		const ways = PULL.filter(({ to }) => to === "ready").map(({ from, only }) => `${from}: ${only.name}`);
		assert.deepEqual(ways, [
			"found: itWasReadHere",
			"found: itWasReadHere",
			"reviewing,second-look: theReviewPassed",
			// Ready already, and stays so while GitHub merges its target into it.
			"ready: itMayLackAMerge",
			"asked-to-merge: itMayNotBeMerged",
			"merging: always",
			"merging: triesAreLeft",
			"stuck,aside: itPassedAndTheOwnerKnows",
		]);
	});

	it("merges only from ready or its card", () => {
		assert.deepEqual(
			PULL.filter(({ to }) => to === "merging").flatMap(({ from }) => from),
			["ready", "asked-to-merge", "asked-to-merge"],
		);
	});
});

function asData(table: readonly Row[]) {
	return table.map(({ from, when, only, to, and = [] }) => ({ from, when, only: wordsOf(only), to, and }));
}

it("engine/README.md, docs/blueprint.md and the data for the page show the table as it is", () => {
	const readme = readFileSync(new URL("../../engine/README.md", import.meta.url), "utf8");
	assert.ok(readme.includes(flowAsMarkdown()), "Run `npm run flow` to write the table into engine/README.md");
	const blueprint = readFileSync(new URL("../../../../docs/blueprint.md", import.meta.url), "utf8");
	assert.ok(blueprint.includes(flowInShort()), "Run `npm run flow` to write the steps into docs/blueprint.md");
	const made = { work: asData(WORK), pull: asData(PULL), here: asData(HERE) };
	assert.deepEqual({ work, pull, here }, JSON.parse(JSON.stringify(made)));
	const written = [...flowAsData().matchAll(/^export const (\w+): readonly FlowRow\[\] = (\[[\s\S]*?^\]);$/gm)];
	const read = Object.fromEntries(written.map(([, name, rows]) => [name, JSON.parse(rows ?? "")]));
	assert.deepEqual(read, { work, pull, here });
});

/** What the engine reads a `name` of: data. A function's or a class's own name is another one in a build. */
const NAMED = [
	"author",
	"github",
	"#desk.seen.repository",
	"repository",
	"file",
	"seen.repository",
	"#github",
	"#seen.repository",
];

it("the engine reads no name of a function or a class", () => {
	const folder = new URL("../../engine/", import.meta.url);
	const read = readdirSync(folder)
		// The script for the pages is axe-core, and runs elsewhere.
		.filter((file) => file.endsWith(".ts") && !["flow-text.ts", "page-script.generated.ts"].includes(file))
		.flatMap((file) => [...readFileSync(new URL(file, folder), "utf8").matchAll(/([\w#.]+)\.name\b/g)])
		.map(([, of = ""]) => of.replace(/^this\./, ""));
	assert.deepEqual(
		read.filter((of) => !NAMED.includes(of) && of !== "user"),
		[],
	);
});
