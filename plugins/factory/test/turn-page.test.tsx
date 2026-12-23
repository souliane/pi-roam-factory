// "Do this first" and "On hold" on the Board: where they are said, what then stands there, and who may.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import { messages } from "../messages.ts";
import { part, type Shown, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, item, TICKET, ticket } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** Shows `now`, once its Board is there. */
async function open(...given: Parameters<typeof shown>): Promise<Shown> {
	on = await shown(...given);
	await on.page.screen.findAllByRole("button", { name: /^(More about|Done)/ });
	return on;
}

const press = async (role: "button" | "menuitem", name: string) =>
	on!.page.user.click(await on!.page.screen.findByRole(role, { name }));
const choices = async () => (await on!.page.screen.findAllByRole("menuitem")).map((each) => each.textContent);
const lineOf = (key: string) => part("item", key).textContent;

const SHOP = { repository: "acme/shop", key: "pull:12" };

it("is said of a line under More", async () => {
	await open(state({ board: [item(12, "found")] }));
	await press("button", "More about acme/shop #12");
	await press("menuitem", "Do this first: acme/shop #12");
	await waitFor(() => assert.deepEqual(on!.sent(), [["setTurn", { ...SHOP, turn: "first" }]]));
	await press("button", "More about acme/shop #12");
	await press("menuitem", "On hold: acme/shop #12");
	await waitFor(() => assert.deepEqual(on!.sent()[1], ["setTurn", { ...SHOP, turn: "hold" }]));
});

it("puts what is first on top of its lane, marked, and takes it back in the same place", async () => {
	await open(state({ board: [item(13, "found", { since: ago(1) }), item(12, "found", { turn: "first" })] }));
	const lines = [...part("lane", "github").querySelectorAll("[data-factory-item]")];
	assert.deepEqual(
		lines.map((line) => line.getAttribute("data-factory-item")),
		["acme/shop pull:12", "acme/shop pull:13"],
	);
	assert.match(lineOf("acme/shop pull:12"), /#12.*First/);
	assert.doesNotMatch(lineOf("acme/shop pull:13"), /First/);
	await press("button", "More about acme/shop #12");
	assert.deepEqual((await choices()).slice(0, 2), ["Not first any more", "On hold"]);
	await press("menuitem", "Not first any more: acme/shop #12");
	await waitFor(() => assert.deepEqual(on!.sent(), [["setTurn", { ...SHOP, turn: null }]]));
});

it("says once what on hold means, with the way on in sight", async () => {
	const board = [item(12, "reviewing", { turn: "hold" }), item(13, "found", { turn: "hold", waits: "hold" })];
	await open(state({ board }));
	assert.match(lineOf("acme/shop pull:12"), /On hold.*Nothing new begins after that\./);
	assert.match(lineOf("acme/shop pull:13"), /On hold, until somebody lets it go on\./);
	assert.doesNotMatch(lineOf("acme/shop pull:13"), /Nothing new begins/);
	await press("button", "Go on: acme/shop #12");
	await waitFor(() => assert.deepEqual(on!.sent(), [["setTurn", { ...SHOP, turn: null }]]));
});

it("is said of a whole ticket, and stands there once while all its lines have it", async () => {
	const own = { ticket: TICKET, kind: "ticket", key: "ticket:t1" } as const;
	const board = [
		item(1, "building", { ...own, turn: "hold" }),
		item(7, "found", { ...own, repository: "acme/search", turn: "hold" }),
		item(3, "merged", { ...own, repository: "acme/emails" }),
	];
	await open(state({ board, tickets: [ticket()] }));
	assert.equal(part("ticket", TICKET).textContent.match(/On hold|Nothing new begins/g)?.length, 2);
	assert.equal(on!.page.screen.getAllByRole("button", { name: /^Go on/ }).length, 1);
	await press("button", "Go on: Move to Python 3.14");
	await press("button", "More about Move to Python 3.14");
	await press("menuitem", "Do this first: Move to Python 3.14");
	await waitFor(() =>
		assert.deepEqual(on!.sent(), [
			["setTicketTurn", { ticket: TICKET, turn: null }],
			["setTicketTurn", { ticket: TICKET, turn: "first" }],
		]),
	);
});

it("stands on each line of a ticket while they differ", async () => {
	const own = { ticket: TICKET, kind: "ticket", key: "ticket:t1" } as const;
	const board = [
		item(1, "building", { ...own, turn: "hold" }),
		item(7, "building", { ...own, repository: "acme/search" }),
	];
	await open(state({ board, tickets: [ticket()] }));
	assert.match(lineOf("acme/shop ticket:t1"), /On hold/);
	assert.doesNotMatch(lineOf("acme/search ticket:t1"), /On hold/);
	assert.ok(on!.page.screen.queryByRole("button", { name: "Go on: Move to Python 3.14" }) === null);
});

it("is seen by a reader without the right, and offered for nothing that is done", async () => {
	const board = [item(12, "found", { turn: "hold" }), item(13, "merged")];
	await open(state({ board }), { ticks: VIEWER });
	assert.match(lineOf("acme/shop pull:12"), /On hold/);
	assert.ok(on!.page.screen.queryByRole("button", { name: /^Go on/ }) === null);
	await press("button", "More about acme/shop #12");
	assert.deepEqual(await choices(), ["Steps"]);
	await on!.page.close(context);
	await open(state({ board }));
	await press("button", "Done 1");
	await press("button", "More about acme/shop #13");
	assert.deepEqual(await choices(), ["Steps"]);
});

it("says on the line why it was refused", async () => {
	await open(state({ board: [item(12, "found", { turn: "hold" })] }), {
		refuse: true,
		refusal: messages.message("notOpen"),
	});
	await press("button", "Go on: acme/shop #12");
	await on!.page.screen.findByText("There is no open work of that name any more.");
	assert.match(lineOf("acme/shop pull:12"), /no open work of that name/);
});
