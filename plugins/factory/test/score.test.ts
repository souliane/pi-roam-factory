// The score card on a real server: a pull request goes its way to the merge, and its counts outlive the Board's line and
// a restart.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { FactoryStore } from "../own.server.ts";
import { type Score, ScoreCard } from "../score.ts";
import type { Count } from "../score-tables.ts";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const KEY = `${SHOP}#8`;
const pull = (state: Item["state"], since: string): Item =>
	issue({ key: KEY, kind: "pull", number: 8, tries: 0, title: "Add a gift card", state, head: "abc", since });

/** The card once `done` passes on it. */
function score(factory: FactoryId, what: string, done: (score: Score) => boolean): Promise<Score> {
	return world.as(async (ctx) => {
		const card = await ctx.get(ScoreCard, { workspace: world.pi, thing: factory });
		return until(card.score, done, within(what, ctx));
	});
}

/** What the store keeps of each piece of work. */
function stored(factory: FactoryId): Promise<readonly Count[]> {
	return world.server.host.root(async (ctx) => {
		const { scores } = await ctx.get(FactoryStore, {});
		return (await scores.of.page({ factory }, 10, ctx)).items.map(({ count }) => count);
	}, context);
}

it("counts a pull request from the first look to the merge, and keeps it when its line is gone", async () => {
	const report = {
		verdict: "pass",
		summary: "Fine.",
		findings: [],
		asked: [{ what: "A card", done: true, how: "Seen." }],
		no_proof: "Text.",
	};
	const factory = await world.factory([{ tool: "souliane__factory__review__report", input: report }, "Done."]);
	const begun = new Date(Date.now() - 60_000).toISOString();
	const reviewing = pull("reviewing", begun);
	world.says(
		{
			answer: {
				...nothing,
				items: [reviewing],
				actions: [start(reviewing, { task: "review", head: "abc", folder: world.clones })],
			},
		},
		{ answer: { ...nothing, items: [pull("merged", new Date().toISOString())] } },
		{ answer: { ...nothing, items: [] } },
	);
	await world.only(factory, "review");
	await world.board(factory, "the merge", ([row]) => row?.state === "merged");
	await world.ran(factory, "review");
	await world.board(factory, "an empty Board", (rows) => rows.length === 0);

	await world.restart();
	const { now } = await score(factory, "the merged piece", ({ now: { merged } }) => merged === 1);
	assert.deepEqual([now.merged, now.firstPassed, now.cost], [1, { hits: 1, of: 1 }, null]);
	const [count] = await stored(factory);
	assert.deepEqual([count!.findings, count!.tries], [0, 0]);
	assert.deepEqual(count!.models, { review: { model: "faux-1", effort: "off" } });
});

it("lets nobody see the card who may not see the factory", async () => {
	const factory = await world.factory(["Done."]);
	const stranger = await person(world.server, { name: "Mallory" }, context);
	await assert.rejects(
		world.as(async (ctx) => ctx.get(ScoreCard, { workspace: world.pi, thing: factory }), stranger),
		{ code: "forbidden" },
	);
});

it("leaves out what was over before anybody counted", async () => {
	const factory = await world.factory(["Done."]);
	world.says({ answer: { ...nothing, items: [pull("merged", new Date().toISOString())] } });
	await world.only(factory, "review");
	await world.ran(factory, "review");
	assert.equal((await score(factory, "the card", () => true)).now.merged, 0);
});
