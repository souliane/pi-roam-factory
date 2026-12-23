// "Do this first" and "On hold" on a real server: what is stored, what the engine hears, and what waits.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import type { FactoryId } from "../contract.ts";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const wish = issue({ state: "found", note: "" });
const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "found", note: "" });
const say = (factory: FactoryId, key: string, turn: "first" | "hold" | null) =>
	world.with(factory, (held, ctx) => held.setTurn!({ repository: SHOP, key, turn }, ctx));

it("holds for an issue and its pull request, reaches the engine, and can be taken back", async () => {
	const factory = await world.factory([]);
	world.says({ answer: { ...nothing, items: [wish, pull] } });
	await world.ran(factory, "code");

	await say(factory, pull.key, "hold");
	const lines = await world.board(factory, "both on hold", (rows) => rows.every(({ turn }) => turn === "hold"));
	assert.equal(lines.length, 2);
	world.says({ answer: { ...nothing, items: [wish, pull] } });
	await world.ran(factory, "code");
	const { first, onHold } = world.asked().at(-1)!.input;
	assert.deepEqual([first, new Set(onHold)], [[], new Set([pull.key, wish.key])]);

	await say(factory, wish.key, "first");
	world.says({ answer: { ...nothing, items: [wish, { ...pull, state: "merged" }] } });
	await world.ran(factory, "code");
	assert.equal(world.asked().at(-1)!.input.first.length, 2);
	await world.board(factory, "what is merged without it", (rows) =>
		rows.every(({ key, turn }) => turn === (key === wish.key ? "first" : null)),
	);
	await assert.rejects(say(factory, pull.key, "hold"), /no open work/);
	await assert.rejects(say(factory, `${SHOP}#99`, "hold"), /no open work/);
});

it("starts no session of a line on hold, also when a look that began before asks for one", async () => {
	const factory = await world.factory(["Done."]);
	world.says({ answer: { ...nothing, items: [wish] } });
	await world.ran(factory, "code");
	await say(factory, wish.key, "hold");
	const building = { ...wish, state: "building" } as const;
	world.says({ answer: { ...nothing, items: [building], actions: [start(building, { folder: world.clones })] } });
	await world.only(factory, "code");
	await world.board(factory, "its wait", ([row]) => row?.waits === "hold");
	assert.equal(await world.sessions(), 0);

	await say(factory, wish.key, null);
	await world.board(factory, "its session", ([row]) => row?.building !== null);
});

it("holds for a ticket in each of its repositories", async () => {
	const factory = await world.factory([], [SHOP, "acme/books"]);
	const { ticket } = await world.with(factory, (held, ctx) =>
		held.createTicket!({ title: "Bump Python", text: "Everywhere.", repositories: "all" }, ctx),
	);
	await world.with(factory, (held, ctx) => held.setTicketTurn!({ ticket, turn: "first" }, ctx));
	const lines = await world.board(factory, "both first", (rows) => rows.every(({ turn }) => turn === "first"));
	assert.equal(lines.length, 2);
	await world.with(factory, (held, ctx) => held.closeTicket!({ ticket }, ctx));
	await assert.rejects(
		world.with(factory, (held, ctx) => held.setTicketTurn!({ ticket, turn: "hold" }, ctx)),
		/no open work/,
	);
});
