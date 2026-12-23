// The status line on a real server: there from the start, with the figures of the machine the test runs on, and the
// allowance from the file in Pi's folder.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type Reference,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import { opened, PiWorld } from "../../shared/test/pi-world.ts";
import { StatusKind } from "../contract.ts";

/** Far below the minute between two readings: whoever opens the page sees the first at once. */
const AT_ONCE = { timeout: 20_000 };

let world: PiWorld;
beforeEach(async () => {
	world = new PiWorld(await opened());
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

type Held = Reference<typeof StatusKind.contract>;

/** Runs `fn` with the status line, as `who` holds it. */
function withLine<T>(fn: (held: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<T>, who?: PiRoamPrincipal): Promise<T> {
	return world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: world.pi, kind: StatusKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the status line", ctx));
		const thing = rows.flatMap((row) => idOf(StatusKind, row) ?? [])[0]!;
		return fn(await ctx.get(StatusKind.contract, { workspace: world.pi, thing }), ctx);
	}, who);
}

/** What tells an allowance now: `ada` has `left` of it. */
function usage(left: number): string {
	const observed_at = new Date(Date.now() - 60_000).toISOString();
	const reset = Math.floor(Date.now() / 1000) + 3600;
	const models = { large: { observed_at, seven_day: { utilization: 1 - left, reset } } };
	return JSON.stringify({ generated_at: observed_at, logins: [{ label: "ada", models }] });
}

/** What is left, once it is told. */
const left = () =>
	withLine(async (held, ctx) => {
		const told = await until(held.allowance!, (now) => now !== null, within("the allowance", ctx));
		return told?.logins.map((login) => login.left);
	});

it(
	"reads the machine Pi runs on, for a person who only looks, too, and no allowance where nothing tells it",
	AT_ONCE,
	async () => {
		const ada = await person(world.server, { name: "Ada", in: [world.pi], role: "viewer" }, context);
		await withLine(async (held, ctx) => {
			const room = await until(held.room!, (now) => now !== null && now.at !== null, within("the room", ctx));
			assert.equal(room?.away, false);
			assert.ok(room?.disk !== null && room!.disk > 0 && room!.disk <= 1);
			assert.ok(room?.load !== null && room!.processors! >= 1);
			assert.equal(await until(held.allowance!, () => true, ctx), null);
		}, ada);
	},
);

it("reads the allowance from the file in Pi's folder, with nothing to set", AT_ONCE, async () => {
	const { home } = world.server;
	const folder = join(home, ".local", "share", "pi", "allowance");
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, "usage.json"), usage(0.75));
	assert.deepEqual(await left(), [0.75]);
});
