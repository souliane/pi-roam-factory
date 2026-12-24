// "How it works": every step of the engine's table is there to press and shows that table's rows; from a line of the
// Board it opens at the step the line is at.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor, within } from "@testing-library/dom";
import { here, pull, work } from "../engine/flow.generated.ts";
import { FactoryView } from "../view-route.ts";
import { WAYS } from "../way.ts";
import { part, type Shown, shown, state, THING, VIEWER } from "./page-kit.tsx";
import { item } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const HOW = `/w/pi/t/${THING}/-/how?view=${FactoryView}`;
const steps = (within: ParentNode) => [...within.querySelectorAll<HTMLElement>("[data-factory-step]")];

describe("the page", () => {
	it("has every step of each table once, and a way back", async () => {
		on = await shown(state(), { address: HOW, ticks: VIEWER });
		await on.page.screen.findByRole("heading", { name: "How it works" });
		const tables = { work, here, pull };
		for (const way of WAYS) {
			const known = new Set(tables[way].flatMap(({ from, to }) => [...from, to]));
			const drawn = steps(part("way", way)).map((step) => step.dataset.factoryStep);
			assert.deepEqual(new Set(drawn), known, way);
			assert.equal(drawn.length, known.size, `${way}: each once`);
		}
		await on.page.user.click(await on.page.screen.findByRole("button", { name: "Back to the Board" }));
		await waitFor(() => assert.ok(part("view", "board") !== null));
	});

	it("shows at a press what can happen at a step, in the table's words", async (t) => {
		on = await shown(state(), { address: HOW });
		await on.page.screen.findByRole("heading", { name: "How it works" });
		const reviewing = steps(part("way", "pull")).find((step) => step.dataset.factoryStep === "reviewing")!;
		assert.equal(within(reviewing).queryAllByRole("listitem").length, 0);
		await on.page.user.click(within(reviewing).getByRole("button"));
		await waitFor(() => assert.notEqual(within(reviewing).queryAllByRole("listitem").length, 0));
		const rows = within(reviewing)
			.getAllByRole("listitem")
			.map((row) => row.textContent?.trim());
		assert.equal(rows.length, pull.filter(({ from }) => from.includes("reviewing")).length);
		t.assert.snapshot(rows);
	});
});

describe("from a line of the Board", () => {
	for (const [kind, way] of [
		["pull", "pull"],
		["issue", "work"],
		["ticket", "work"],
	] as const)
		it(`opens the way of a line of kind ${kind} at its step`, async () => {
			on = await shown(state({ board: [item(12, "found", { kind })] }));
			await on.page.user.click(await on.page.screen.findByRole("button", { name: "More about acme/shop #12" }));
			await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
			await on.page.screen.findByText("It is here now");
			const here = steps(part("way", way)).filter((step) => step.dataset.here !== undefined);
			assert.deepEqual(
				here.map((step) => [step.dataset.factoryStep, step.querySelector("button")?.getAttribute("aria-expanded")]),
				[["found", "true"]],
			);
		});
});
