// A line of the Board opened: what its change looks like.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import { type Shown, shown, state, VIEWER } from "./page-kit.tsx";
import { item, SEEN } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const press = async (name: string) => on!.page.user.click(await on!.page.screen.findByRole("button", { name }));

it("shows its pictures, and only a line with some offers them", async () => {
	on = await shown(state({ board: [item(12, "ready", { seen: [SEEN] }), item(13, "ready")] }), { ticks: VIEWER });
	await press("What it looks like: acme/shop #12");
	await on.page.screen.findByText("/basket, 390 px wide");
	assert.ok(on.page.screen.queryByRole("button", { name: "What it looks like: acme/shop #13" }) === null);
	on.page.back();
	await waitFor(() => assert.ok(on!.page.screen.queryByText("/basket, 390 px wide") === null));
});
