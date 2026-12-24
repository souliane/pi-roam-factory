// The repair of a red default branch starts before other work that waited longer, on a real server.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

it("starts before what waited longer, and the machine gets the next agent only later", async () => {
	// Its agent is still at work when the Board is looked at: once it is done, the other one starts.
	const factory = await world.factory([{ tool: "bash", input: { command: "sleep 60" } }, "Done."]);
	const building = { state: "building", tries: 0 } as const;
	const wish = issue(building);
	const branch = "factory/red-bbbbbbb";
	const main = issue({ ...building, key: `${SHOP}#red-bbbbbbb`, kind: "main", number: null, branch });
	const actions = [start(wish, { folder: world.clones }), start(main, { folder: world.clones })];
	world.says({ answer: { ...nothing, items: [wish, main], actions } });
	await world.only(factory, "code");

	const lines = await world.board(factory, "the first session", (rows) => rows.some((row) => row.building !== null));
	const stateOf = (key: string) => lines.find((row) => row.key === key);
	assert.ok(stateOf(main.key)?.building, "the repair of the default branch");
	assert.equal(stateOf(wish.key)?.building, null);
	assert.equal(stateOf(wish.key)?.waits, "busy");
});
