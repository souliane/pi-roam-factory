// A factory's figures in Pi's lists, on a real server: there without the factory being opened, gone with the work, right
// again after a restart, and on the factory's own place too.

import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type ThingId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import { FactoryKind } from "../contract.ts";
import { FactoryPlace } from "../place.ts";
import { issue, nothing, World } from "./kit.ts";

let world: World;
before(async () => {
	world = await World.open();
});
after(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const NOTHING = { waiting: 0, working: 0, failing: 0 };

/** What Pi's lists say of `row`, once they say `attention`. */
async function said(row: ThingId | WorkspaceId, attention: string): Promise<unknown> {
	return comes(`a row that says ${attention}`, async () => {
		const [facts] = await world.server.host.root(
			async (ctx) => (await ctx.get(Things, {})).factsOf({ rows: [row] }, ctx),
			context,
		);
		return facts?.summary !== null && facts?.attention === attention && facts.summary;
	});
}

it("says how much waits, and says it again after a restart", { timeout: 120_000 }, async () => {
	const factory = await world.factory([]);
	assert.deepEqual(await said(factory, "none"), NOTHING);
	const waits = issue({ state: "stuck", note: "Two tries didn't solve it." });
	// The same at every look: after a start each loop looks by itself.
	world.says({ answer: { ...nothing, items: [waits] } });
	await world.only(factory, "code");
	assert.deepEqual(await said(factory, "needs-you"), { ...NOTHING, waiting: 1 });
	await world.with(factory, (held, ctx) =>
		until(held.figures!, ({ waiting }) => waiting === 1, within("the figures of who opens it", ctx)),
	);
	await world.restart();
	assert.deepEqual(await said(factory, "needs-you"), { ...NOTHING, waiting: 1 });
	world.says({ answer: { ...nothing, items: [{ ...waits, state: "closed" }] } });
	await world.ran(factory, "code");
	assert.deepEqual(await said(factory, "none"), NOTHING);
});

it("says it of the factory's own place", { timeout: 120_000 }, async () => {
	const place = await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => withTicks(pi, "make") !== undefined, within("Make", ctx));
		const input = { location: { machine: world.machine, folder: world.clones } };
		const made = await withTicks(pi, "make")!.makeWorkspace({ kind: FactoryPlace.name, name: "Factory", input }, ctx);
		const list = await ctx.get(ThingsList, { workspace: made.workspace, kind: FactoryKind.name, from: "here" });
		await until(list.list, ({ rows }) => rows.length === 1, within("its factory", ctx));
		return made.workspace;
	});
	assert.deepEqual(await said(place, "none"), NOTHING);
});
