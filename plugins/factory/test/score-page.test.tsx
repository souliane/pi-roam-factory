// The score card on the page: each figure with its meaning, counts instead of percentages while they are few, and plain
// words where something isn't known.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { type Score, ScoreCard } from "../score.ts";
import { FactoryView } from "../view-route.ts";
import { part, type Shown, shown, state, THING, VIEWER } from "./page-kit.tsx";
import { SCORE } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const ADDRESS = `/w/pi/t/${THING}/-/score?view=${FactoryView}`;
const lines = (within: Element) => [...within.children].map((line) => line.textContent?.trim());

/** A page that finds this card. */
function open(score: Score, options: Parameters<typeof shown>[1]): Promise<Shown> {
	const serve: StandIn = {
		serve: (host) =>
			host.serve(ScoreCard, (_params, _principal, _admitted, self) => ({ score: standInValue(score).watch(self) }), {
				admit: () => constant(allow({})),
			}),
	};
	return shown(state(), { serve: [serve], ...options });
}

describe("the score card", () => {
	it("shows both months of each figure to a reader, and leads back to the Board", async (t) => {
		on = await open(SCORE, { address: ADDRESS, ticks: VIEWER });
		await on.page.screen.findByRole("heading", { name: "Score" });
		await on.page.screen.findByText("Merged lately");
		t.assert.snapshot([...document.querySelectorAll("[data-factory-figure]")].map(lines));
		await on.page.user.click(on.page.screen.getByRole("button", { name: "Back to the Board" }));
		await waitFor(() => assert.ok(part("view", "board") !== null));
	});

	it("shows what happened on the way of each merged piece, or that nobody knows", async (t) => {
		on = await open(SCORE, { address: ADDRESS });
		await on.page.screen.findByText("Merged lately");
		t.assert.snapshot([...document.querySelectorAll("[data-factory-piece]")].map(lines));
		const link = on.page.screen.getByRole("link", { name: "Show the delivery date" });
		assert.equal(link.getAttribute("href"), "https://github.com/acme/shop/pull/48");
		assert.ok(on.page.screen.queryByRole("link", { name: "Round prices" }) === null);
	});

	it("says so while nothing was merged", async () => {
		on = await open({ ...SCORE, pieces: [] }, { address: ADDRESS });
		await on.page.screen.findByText("Nothing was merged since the factory counts.");
	});

	it("is reached from the settings", async () => {
		on = await shown(state(), { part: "settings", ticks: VIEWER });
		const row = await on.page.screen.findByRole("link", { name: "Score" });
		assert.match(row.getAttribute("href")!, /\/-\/score/);
	});
});
