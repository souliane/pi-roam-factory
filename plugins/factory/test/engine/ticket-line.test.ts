// A ticket's work starts from the line the plugin puts on the Board before the engine's first look, just as it stores it.
import assert from "node:assert/strict";
import { it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import type { TicketId } from "../../contract.ts";
import type { Action } from "../../engine/shapes.ts";
import { newTicketLine } from "../../rows.ts";
import { THING } from "../rows.ts";
import { Shop } from "./shop.ts";

it("starts a ticket from the plugin's own line as it does from none", async (test) => {
	const starts: (readonly Action[])[] = [];
	for (const listed of [true, false]) {
		const shop = new Shop(test);
		const made = { factory: THING, name: "acme/shop", repository: "acme/shop", ticket: "t9" as TicketId };
		const { item } = newTicketLine({
			...made,
			title: "Python 3.14",
			now: epochOf(Date.parse("2026-12-22T10:00:00Z")),
		});
		shop.items = listed ? [item] : [];
		shop.tickets = [{ key: "ticket:t9", title: "Python 3.14", text: "Raise it." }];
		const { actions } = await shop.tick("code");
		starts.push(shop.shown(actions));
	}
	const [first] = starts[0]!;
	assert.ok(first?.type === "start" && first.branch?.endsWith("t9"));
	assert.deepEqual(starts[0], starts[1]);
});
