// The status line on a real server: there from the start, with the figures of the machine the test runs on and the allowance
// from a file on it; and who may name that file.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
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

it("reads the machine Pi runs on, and the allowance as soon as its place is named", async () => {
	await withLine(async (held, ctx) => {
		const room = await until(held.room!, (now) => now !== null && now.at !== null, within("the room", ctx));
		assert.equal(room?.away, false);
		assert.ok(room?.disk !== null && room!.disk > 0 && room!.disk <= 1);
		assert.ok(room?.load !== null && room!.processors! >= 1);
		assert.equal(await until(held.allowance!, () => true, ctx), null);

		const file = join(world.root, "usage.json");
		const observed_at = new Date(Date.now() - 60_000).toISOString();
		const reset = Math.floor(Date.now() / 1000) + 3600;
		const models = { large: { observed_at, seven_day: { utilization: 0.25, reset } } };
		writeFileSync(file, JSON.stringify({ generated_at: observed_at, logins: [{ label: "ada", models }] }));
		await held.readAllowanceFrom!({ from: file }, ctx);
		const told = await until(held.allowance!, (now) => now !== null, within("the allowance", ctx));
		assert.deepEqual(told?.logins, [
			{ name: "ada", left: 0.75, backAt: reset * 1000, seenAt: Date.parse(observed_at) },
		]);

		await held.readAllowanceFrom!({ from: "" }, ctx);
		await until(held.allowance!, (now) => now === null, within("no allowance again", ctx));
	});
});

it("keeps the place over a restart, and takes only an address or a full path", async () => {
	await withLine(async (held, ctx) => {
		await held.readAllowanceFrom!({ from: "/srv/usage.json" }, ctx);
		for (const from of ["usage.json", "ftp://acme.example/usage", "https://"])
			await assert.rejects(held.readAllowanceFrom!({ from }, ctx), from);
		await assert.rejects(
			held.readAllowanceFrom!({ from: "https://acme.example:usage" }, ctx),
			/no address and no file/,
		);
	});
	await world.restart();
	await withLine(async (held, ctx) => {
		assert.equal(await until(held.allowanceFrom!, () => true, ctx), "/srv/usage.json");
	});
});

it("lets a person who only looks read it, but neither see nor set where the allowance is told", async () => {
	const ada = await person(world.server, { name: "Ada", in: [world.pi], role: "editor" }, context);
	await withLine(async (held, ctx) => {
		await until(held.room!, (now) => now !== null, within("the room", ctx));
		assert.deepEqual([held.allowanceFrom, held.readAllowanceFrom], [undefined, undefined]);
	}, ada);
});
