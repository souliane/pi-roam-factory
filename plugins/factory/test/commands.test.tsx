// The two commands in the command menu: a ticket and a pause from any page, for the factory used last, and only for who
// may.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor } from "@testing-library/dom";
import { FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { PARTICIPANT, type Shown, shown, state, THING, VIEWER } from "./page-kit.tsx";
import { repository } from "./sample.ts";

const SHOP = ids.thing("shop", FactoryKind);
const TICKET = "Write a ticket…";
const PAUSE = "Factory: pause all…";
/** The Pi's own settings: a page that shows no factory. */
const ELSEWHERE = `/w/${ids.workspace("pi")}/settings`;
const PHONE = { width: 390, height: 844, phone: true };

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** Opens a page without a factory on it, then the command menu by its key, and looks for "factory" or "ticket". */
async function menu(now = state(), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { commandMenu: true, address: ELSEWHERE, ticks: PARTICIPANT, ...options });
	await on.page.user.keyboard("{Control>}k{/Control}");
	await on.page.screen.findByRole("combobox");
	return on;
}

const offered = () =>
	[TICKET, PAUSE].filter((name) => on!.page.screen.queryByRole("option", { name: new RegExp(name) }) !== null);
const found = (name: string) => on!.page.screen.findByRole("option", { name: new RegExp(name) });

describe("the commands", () => {
	it("write a ticket from any page, by keyboard", async () => {
		const { page, sent } = await menu();
		await found(TICKET);
		await page.user.keyboard("write a ticket{Enter}");
		const title = await page.screen.findByRole("textbox", { name: "What should be different?" });
		await page.user.type(title, "Add a gift card");
		await page.user.type(page.screen.getByRole("textbox", { name: /^What to do, and how/ }), "One can buy it.");
		await page.user.click(page.screen.getByRole("button", { name: "Start" }));
		await waitFor(() =>
			assert.deepEqual(sent(), [
				[
					"createTicket",
					{ title: "Add a gift card", text: "One can buy it.", repositories: [repository().repository] },
				],
			]),
		);
		await waitFor(() => assert.ok(document.querySelector("[data-factory-new-ticket]") === null, "the sheet closed"));
	});

	it("pause all of it, by touch on a phone, after asking", async () => {
		const { page, sent } = await menu(state(), { start: { viewport: PHONE } });
		await page.user.click(await found(PAUSE));
		await page.screen.findByText("Pause Factory?");
		assert.deepEqual(sent(), []);
		await page.user.click(page.screen.getByRole("button", { name: "Pause" }));
		await waitFor(() => assert.deepEqual(sent(), [["choosePreset", { preset: "off" }]]));
	});

	it("are about the factory used last", async () => {
		const factories = [
			{ thing: THING, name: "Garden", board: [] },
			{ thing: SHOP, name: "Shop", board: [] },
		];
		on = await shown(state(), { address: `/?app=${FactoryApp}`, commandMenu: true, factories });
		await on.page.user.click(await on.page.screen.findByText("Shop"));
		await on.page.screen.findByRole("tab", { name: "Loops" });
		await on.page.user.keyboard("{Control>}k{/Control}");
		await on.page.user.click(await found(PAUSE));
		await on.page.screen.findByText("Pause Shop?");
	});
});

describe("the commands don't show", () => {
	/** Opens the menu once `ready` shows: what the commands need to know is read by then. */
	const offeredOnce = async (ready: string | RegExp, options: Parameters<typeof shown>[1]) => {
		on = await shown(state(), { commandMenu: true, ...options });
		await on.page.screen.findByText(ready);
		await on.page.user.keyboard("{Control>}k{/Control}");
		await on.page.screen.findAllByRole("option");
		return offered();
	};

	it("to a reader who may only look", async () => {
		assert.deepEqual(await offeredOnce("Nothing here yet", { ticks: VIEWER }), []);
	});

	it("without a factory", async () => {
		const options = { address: `/?app=${FactoryApp}`, factories: [] };
		assert.deepEqual(await offeredOnce(/Ask an owner of this Pi/, options), []);
	});

	it("where they would do nothing: no repository, and paused already", async () => {
		await menu(state({ repositories: [] }));
		await found(PAUSE);
		assert.deepEqual(offered(), [PAUSE]);
		await on!.page.close(context);
		await menu(state({ preset: "off" }));
		await found(TICKET);
		assert.deepEqual(offered(), [TICKET]);
	});
});
