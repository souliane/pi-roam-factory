// The factory and the loops people made in its place: Off switches them off, too, and none of their sessions writes a
// ticket.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type KindName, ThingsList, type TypedPath, until, Workspace } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type LoopsId, LoopsKind, type NewLoop } from "../../loops/contract.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { FactoryPlace } from "../place.ts";
import { resultsOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

/** A list with `loop` in it, where the factory is. */
function loops(loop: NewLoop): Promise<LoopsId> {
	return world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeThing !== undefined, within("Make in Pi", ctx));
		const made = await pi.makeThing!({ kind: LoopsKind.name, name: "Loops", input: { loops: [loop] } }, ctx);
		return made.thing as LoopsId;
	});
}

const DAILY: NewLoop = {
	name: "Press review",
	when: { kind: "days", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], at: "07:00", zone: "UTC" },
	instruction: "Read the news.",
};

it("the preset Off switches them off, and no other preset touches them", async () => {
	const factory = await world.factory([], []);
	const list = await loops({ ...DAILY, on: true, model: await world.model([]) });
	const preset = (what: string, is: string | null) =>
		world.with(factory, (held, ctx) => until(held.preset!, (now) => now === is, within(what, ctx)));
	const choose = (preset: string) => world.with(factory, (held, ctx) => held.choosePreset!({ preset }, ctx));
	const loop = () =>
		world.as(async (ctx) => {
			const held = await ctx.get(LoopsKind.contract, { workspace: world.pi, thing: list });
			return (await until(held.loops!, () => true, ctx))[0]!;
		});
	await preset("a mix: only the person's loop is on", null);
	await choose("working");
	assert.equal((await loop()).on, true);
	await preset("Working", "working");
	await choose("off");
	const { on, nextRunAt } = await loop();
	assert.deepEqual([on, nextRunAt], [false, null]);
	await preset("Off", "off");
	await choose("reviews");
	assert.equal((await loop()).on, false);
});

it("none of their sessions writes a ticket", async () => {
	const factory = await world.factory([]);
	const input = { factory, title: "T", text: "t", repositories: "all" };
	const code = `return await tools.souliane__factory__factory__create_ticket(${JSON.stringify(input)})`;
	const model = await world.model([{ tool: "codemode", input: { code } }, "Done."]);
	const list = await loops({ ...DAILY, model });
	const session = await world.as(async (ctx) => {
		const held = await ctx.get(LoopsKind.contract, { workspace: world.pi, thing: list });
		const [first] = await until(held.loops!, ({ length }) => length > 0, within("the loop", ctx));
		await held.runLoop!({ loop: first!.loop }, ctx);
		return (await until(held.loops!, ([now]) => now?.session !== null, within("its session", ctx)))[0]!.session!;
	});
	const entries = await world.transcript(session, "the refusal", (now) => resultsOf(now).length > 0);
	assert.match(resultsOf(entries)[0]!, /closed to this session/);
});

it("a factory's own place can be at work from the start, with an empty list of loops beside the factory", async () => {
	const model = await world.model(["Done."]);
	await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
		const input = {
			location: { machine: world.machine, folder: world.clones as TypedPath },
			preset: "working",
			model,
		};
		const { workspace } = await pi.makeWorkspace!({ kind: FactoryPlace.name, name: "Factory", input }, ctx);
		const only = async (kind: KindName) => {
			const { list } = await ctx.get(ThingsList, { workspace, kind, from: "here" });
			return (await until(list, ({ rows }) => rows.length > 0, within(kind, ctx))).rows[0]!;
		};
		const thing = (await only(FactoryKind.name)).thing as FactoryId;
		const factory = await ctx.get(FactoryKind.contract, { workspace, thing });
		await until(factory.preset!, (now) => now === "working", within("Working", ctx));
		const list = await only(LoopsKind.name);
		assert.deepEqual([list.fixed, list.name], [true, "Loops"]);
	});
});

it("a loop in the factory's place works with the model Pi shows, though nobody chose a default", async () => {
	await world.model([{ tool: "souliane__loops__result__hand_in", input: { title: "T", text: "t" } }, "Done."]);
	await world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
		const input = { location: { machine: world.machine, folder: world.clones as TypedPath }, preset: "off" };
		const { workspace } = await pi.makeWorkspace!({ kind: FactoryPlace.name, name: "Factory", input }, ctx);
		const { list } = await ctx.get(ThingsList, { workspace, kind: LoopsKind.name, from: "here" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the list", ctx));
		const held = await ctx.get(LoopsKind.contract, { workspace, thing: rows[0]!.thing as LoopsId });
		await until(held.state, () => held.addLoop !== undefined, within("Add", ctx));
		const { loop } = await held.addLoop!(DAILY, ctx);
		await held.switchLoop!({ loop, on: true }, ctx);
		await held.runLoop!({ loop }, ctx);
		const [ran] = await until(held.loops!, ([now]) => (now?.lastRunAt ?? null) !== null, within("a run", ctx));
		assert.deepEqual([ran!.on, ran!.failure, ran!.results.length], [true, null, 1]);
	});
});
