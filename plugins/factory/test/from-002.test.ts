// A session of the look before building, which 0.0.2 had: its row stays after its end, and stands in nobody's way.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { issues, nothing, SHOP, start, World } from "./kit.ts";

it("starts the next agent where one of its sessions waited or ended, and reads the work its line is about", async () => {
	const world = await World.open();
	try {
		const factory = await world.factory([{ tool: "bash", input: { command: "sleep 600" } }, "Done."]);
		const items = issues(7, 8, 9);
		const [atWork, , ended] = items.map((item) => item.key);
		const begins = items.map((item) => start(item, { folder: world.clones }));
		world.says({ answer: { ...nothing, items, actions: begins } }, { answer: { ...nothing, items } });
		await world.only(factory, "code");
		await world.board(factory, "one at work, two waiting", (rows) => {
			const busy = rows.filter((row) => row.waits === "busy");
			return busy.length === 2 && rows.some((row) => row.building !== null);
		});

		// As 0.0.2 left them.
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		const sessions = '"souliane.factory.store:souliane.factory.sessions"';
		await store.exec(`UPDATE ${sessions} SET "task" = 'check'`);
		await store.exec(`UPDATE ${sessions} SET "status" = 'ended' WHERE "key" = '${ended}'`);
		await store.close();
		await world.restart();

		const { text } = await world.with(factory, (held, ctx) => held.work!({ repository: SHOP, key: atWork! }, ctx));
		assert.match(text, /^\*\*Add a gift card\*\*/);

		const next = begins.filter(({ key }) => key !== atWork);
		world.says({ answer: { ...nothing, items, actions: next } }, { answer: { ...nothing, items } });
		await world.ran(factory, "code");
		await world.board(factory, "an agent on the line of each", (rows) => rows.every((row) => row.building !== null));
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
		);
		assert.deepEqual(world.server.errors, []);
	} finally {
		await world.close();
	}
});
