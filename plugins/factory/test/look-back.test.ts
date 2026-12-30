// A factory's loop "Look back" on a real server: who gets it, and what its runs are told.
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { LoopsAnywhere } from "../../loops/contract.server.ts";
import { type Loop, type LoopId, type LoopsId, LoopsKind } from "../../loops/contract.ts";
import { handIn, textOf } from "../../loops/test/kit.ts";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { issue, nothing, type World, worldForEach } from "./kit.ts";

let world: World;
worldForEach((opened) => {
	world = opened;
});

/** Runs `fn` with the first list of loops right in Pi, once there is one. */
function withLoops<T>(
	fn: (held: Reference<typeof LoopsKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	return world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: world.pi, kind: LoopsKind.name, from: "here" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("a list of loops", ctx));
		const thing = rows[0]!.thing as LoopsId;
		return fn(await ctx.get(LoopsKind.contract, { workspace: world.pi, thing }), ctx);
	});
}

/** The loops there once `done` passes. */
function loops(what: string, done: (all: readonly Loop[]) => boolean): Promise<readonly Loop[]> {
	return withLoops((held, ctx) => until(held.loops!, done, within(what, ctx)));
}

const idOf = (factory: FactoryId) => `look-back-${factory}` as LoopId;
const of = (factory: FactoryId) => (all: readonly Loop[]) => all.find(({ loop }) => loop === idOf(factory));

/** Runs the factory's "Look back" now and waits for its end. */
async function ranLookBack(factory: FactoryId): Promise<Loop> {
	const before = of(factory)(await loops("the loop", () => true))!.lastRunAt ?? 0;
	await withLoops((held, ctx) => held.runLoop!({ loop: idOf(factory) }, ctx));
	const isOver = ({ running, lastRunAt }: Loop) => !running && (lastRunAt ?? 0) > before;
	return of(factory)(await loops("the run's end", (all) => isOver(of(factory)(all)!)))!;
}

/** Switches the factory's Coding on and answers its "Look back" once it has one. */
async function atWork(factory: FactoryId): Promise<Loop> {
	// The routine that gives it looks every 30 seconds.
	world.pass(60_000);
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: true }, ctx));
	return of(factory)(await loops("its Look back", (all) => of(factory)(all) !== undefined))!;
}

it("is given once to each factory at work, not to one that is off, and stays away once deleted", async () => {
	const off = await world.factory(["Done."], []);
	const first = await world.factory(["Done."], []);
	const look = await atWork(first);
	const when = look.when.kind === "days" && [look.when.at, look.when.days.length];
	assert.deepEqual([look.name, look.on, when, look.location?.folder], ["Look back", true, ["05:30", 7], world.clones]);
	assert.match(look.instruction, /^Look back over/);
	assert.equal(of(off)(await loops("the loops", () => true)), undefined);

	await withLoops((held, ctx) => held.removeLoop!({ loop: idOf(first) }, ctx));
	await world.restart();
	await atWork(await world.factory(["Done."], []));
	const all = await loops("the loops", () => true);
	assert.deepEqual([of(first)(all), of(off)(all), all.length], [undefined, undefined, 1]);
});

it("of one factory is nothing to another in the same place: an Off one reads Off, and its Off leaves it on", async () => {
	const off = await world.factory(["Done."], []);
	const on = await world.factory(["Done."], []);
	await atWork(on);
	const reads = (factory: FactoryId, preset: string | null) =>
		world.with(factory, (held, ctx) => until(held.preset!, (now) => now === preset, within(`${preset}`, ctx)));
	const pressOff = (factory: FactoryId) =>
		world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));
	const isOn = async () => of(on)(await loops("the loops", () => true))!.on;

	await reads(off, "off");
	const { text } = await world.with(off, (held, ctx) => held.status!({}, ctx));
	assert.match(text, /^Every loop is off/);
	await pressOff(off);
	assert.equal(await isOn(), true);

	// Its own counts for it, and its own Off switches that off.
	await pressOff(on);
	assert.equal(await isOn(), false);
	await reads(on, "off");
	await withLoops((held, ctx) => held.switchLoop!({ loop: idOf(on), on: true }, ctx));
	await reads(on, null);
});

it("goes with its factory, and one that was left behind starts nothing", async () => {
	const factory = await world.factory(["Done."], []);
	const { name, when, instruction, location } = await atWork(factory);
	await world.server.host.root(async (ctx) => (await ctx.get(Things, {})).remove({ thing: factory }, ctx), context);
	await loops("no Look back", (all) => all.length === 0);
	// As where the factory is deleted while its loop is made.
	const make = { name, when, instruction, location: location!, on: true };
	await world.server.host.root(async (ctx) => {
		const left = { workspace: world.pi, person: world.owner.person, loop: idOf(factory), make };
		await (await ctx.get(LoopsAnywhere, {})).add(left, ctx);
	}, context);
	const after = await ranLookBack(factory);
	assert.deepEqual([after.session, after.results, after.failure], [null, [], null]);
});

it("says where it couldn't be added, and tries again", async (t) => {
	const log = t.mock.method(console, "error", () => {});
	const isSaid = () => log.mock.calls.some((call) => String(call.arguments[0]).includes("did not get its loop"));
	const factory = await world.factory(["Done."], []);
	// Its folder is gone when the loop is to be made.
	rmSync(world.clones, { recursive: true });
	world.pass(60_000);
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: true }, ctx));
	await comes("the fault", isSaid);
	mkdirSync(world.clones);
	assert.equal((await atWork(factory)).name, "Look back");
});

it("makes no session on a quiet day, and gives one with trouble the list and the last result", async () => {
	const factory = await world.factory([handIn({ title: "The setup", text: "It fails in the shop." }), "Done."]);
	await atWork(factory);
	const quiet = await ranLookBack(factory);
	assert.deepEqual([quiet.session, quiet.results, quiet.failure], [null, [], null]);

	const all: Item[] = [];
	/** Has Coding put issue `number` aside, and runs Look back; answers what its session was told. */
	const trouble = async (number: number) => {
		const item = issue({ key: `acme/shop#${number}`, number, state: "aside" });
		all.push(item);
		const step = { key: item.key, from: "building", to: "aside", when: "the session ended", only: "" } as const;
		// The engine lists all the work there is, each time.
		const answer = { ...nothing, items: [...all] };
		world.says({ answer: { ...answer, steps: [{ ...step, by: "agent", note: "Its setup fails." }] } }, { answer });
		await world.ran(factory, "code");
		const { session } = await ranLookBack(factory);
		const entries = await world.transcript(session!, "its first message", (now) => now.length > 0);
		return textOf(entries[0]);
	};
	const first = await trouble(7);
	assert.match(first, /## Material for this run, no order[\s\S]*"why": "Put aside: the session ended"/);
	assert.match(first, /"lastNote": "Its setup fails\."/);
	assert.match(await trouble(8), /"#8"[\s\S]*It fails in the shop\./);
});
