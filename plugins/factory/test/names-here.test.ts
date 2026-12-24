// The engine hears what the person called things in Pi when the repository is public, on a real server.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { SHOP, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

it("names the places and the repositories of every factory for a public repository, and none for a private one", async () => {
	await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => withTicks(pi, "make") !== undefined, within("Make", ctx));
		const input = { machine: world.machine, folder: world.clones };
		await withTicks(pi, "make")!.makeWorkspace({ kind: Project.name, name: "Summer 2031", input }, ctx);
	});
	const other = await world.factory([], ["acme/ledger"]);
	const factory = await world.factory([]);

	await world.ran(factory, "code");
	assert.equal(world.asked().at(-1)!.input.names, undefined);

	world.engine.isPublic = true;
	await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	await world.with(factory, (held, ctx) =>
		until(held.repositories!, ([row]) => row?.public === true, within("a public shop", ctx)),
	);
	await world.ran(factory, "code");
	const { names = [] } = world.asked().at(-1)!.input;
	for (const name of ["Summer 2031", "acme/ledger", SHOP]) assert.ok(names.includes(name), `${name}: ${names}`);
	assert.ok(other);
});
