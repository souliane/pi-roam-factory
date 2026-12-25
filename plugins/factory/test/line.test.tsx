// A line of the Board opened: what its change looks like, and what happened to it so far with the rows of the table it
// took.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor, within } from "@testing-library/dom";
import { pull } from "../engine/flow.generated.ts";
import type { TakenStep } from "../step-history.ts";
import { part, type Shown, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, item, REVIEW, SEEN } from "./sample.ts";

const NOTHING_FOUND: string[] = [];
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

it("tells every step it took, the newest first, and marks the row of the table", async () => {
	const row = pull.find(({ to, from }) => to === "reviewing" && from.includes("found"))!;
	const later = pull.find(({ to, from }) => to === "findings" && from.includes("reviewing"))!;
	const step = { order: 0, note: "", words: "", found: NOTHING_FOUND, session: null } as const;
	const taken: TakenStep[] = [
		{ ...step, at: ago(30), from: "found", to: "reviewing", when: row.when, only: row.only, by: "factory" },
		{
			...step,
			at: ago(5),
			from: "reviewing",
			to: "findings",
			when: later.when,
			only: later.only,
			by: "agent",
			session: REVIEW,
		},
	];
	on = await shown(state({ board: [item(12, "findings")] }), { taken });
	await press("More about acme/shop #12");
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	const lines = [
		...(await on.page.screen.findByRole("region", { name: "What happened so far" })).querySelectorAll("li"),
	];
	assert.match(lines[0]!.textContent, /^5 minutes ago: Findings.*\(an agent\)\. Its session$/);
	assert.match(lines[1]!.textContent, /^30 minutes ago: Reviewing.*\(the factory\)\. $/);
	const found = within(part("way", "pull")).getByRole("button", { name: /^Found/ });
	await on.page.user.click(found);
	const marked = [...part("step", "found").querySelectorAll("[data-taken]")];
	assert.equal(marked.length, 1);
	assert.match(marked[0]!.textContent, /Reviewing.*It went this way/);
});

it("shows below a step what a review found that GitHub didn't get", async () => {
	const found = ["src/shop.ts:3: It rounds down.", "It names a customer."];
	const by = { when: "the session ended", only: "", by: "agent", words: "", note: "", session: null } as const;
	const taken: TakenStep[] = [{ ...by, order: 0, at: ago(5), from: "reviewing", to: "findings", found }];
	on = await shown(state({ board: [item(12, "findings")] }), { taken });
	await press("More about acme/shop #12");
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	const history = await on.page.screen.findByRole("region", { name: "What happened so far" });
	const shownThere = [...history.querySelectorAll("blockquote")].map((each) => each.textContent);
	assert.deepEqual(shownThere, found);
});

it("shows below a step what a person wrote, as they wrote it", async () => {
	const step = { order: 0, note: "", found: NOTHING_FOUND, session: null, at: ago(5) } as const;
	const taken: TakenStep[] = [
		{
			...step,
			from: "asked-to-merge",
			to: "findings",
			when: "sent back with a wish",
			only: "",
			by: "person",
			words: "Round up.\nAlways.",
		},
	];
	on = await shown(state({ board: [item(12, "findings")] }), { taken });
	await press("More about acme/shop #12");
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	const [line] = (await on.page.screen.findByRole("region", { name: "What happened so far" })).querySelectorAll("li");

	assert.match(line!.textContent, /^5 minutes ago: FindingsSent back with a wish \(a person\)\./);
	assert.equal(line!.querySelector("blockquote")?.textContent, "Round up.\nAlways.");
});

it("says since when a line is where it is, if no step of it is known", async () => {
	on = await shown(state({ board: [item(12, "found", { since: ago(480) })] }), { taken: [] });
	await press("More about acme/shop #12");
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	await on.page.screen.findByText("It came to this step 8 hours ago.");
	assert.ok(on.page.screen.queryByText("What happened so far") === null);
});

it("has the button from the beginning, and says that the card comes later: a press brings it up", async () => {
	const asked = { request: "r1" as never };
	on = await shown(
		state({ board: [item(12, "asked-to-merge"), item(13, "asked-to-merge", asked), item(14, "ready")] }),
	);
	const { screen } = on.page;
	await screen.findByRole("button", { name: "Answer: acme/shop #13" });
	assert.equal((await screen.findAllByText(/^The card in your Inbox comes in 20 minutes at most/)).length, 1);
	assert.ok(screen.queryByRole("button", { name: "Answer: acme/shop #14" }) === null);
	await press("Answer: acme/shop #12");

	await waitFor(() =>
		assert.deepEqual(on!.sent(), [["askNow", { repository: "acme/shop", key: item(12, "ready").key }]]),
	);
	await screen.findByRole("dialog");
});
