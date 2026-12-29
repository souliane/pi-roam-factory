// The command in the command menu: a pause from any page, for the factory used last, and only for who may.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor } from "@testing-library/dom";
import { FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { PARTICIPANT, type Shown, shown, state, THING, VIEWER } from "./page-kit.tsx";

const SHOP = ids.thing("shop", FactoryKind);
const PAUSE = "Factory: pause all…";
/** The Pi's own settings: a page that shows no factory. */
const ELSEWHERE = `/w/${ids.workspace("pi")}/settings`;
const PHONE = { width: 390, height: 844, phone: true };

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** Opens a page without a factory on it, then the command menu by its key. */
async function menu(now = state(), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { commandMenu: true, address: ELSEWHERE, ticks: PARTICIPANT, ...options });
	await on.page.user.keyboard("{Control>}k{/Control}");
	await on.page.screen.findByRole("combobox");
	return on;
}

const isOffered = () => on!.page.screen.queryByRole("option", { name: new RegExp(PAUSE) }) !== null;
const found = (name: string) => on!.page.screen.findByRole("option", { name: new RegExp(name) });

describe("the command to pause", () => {
	it("pauses all of it, by touch on a phone, after asking", async () => {
		const { page, sent } = await menu(state(), { start: { viewport: PHONE } });
		await page.user.click(await found(PAUSE));
		await page.screen.findByText("Pause Factory?");
		assert.deepEqual(sent(), []);
		await page.user.click(page.screen.getByRole("button", { name: "Pause" }));
		await waitFor(() => assert.deepEqual(sent(), [["choosePreset", { preset: "off" }]]));
	});

	it("is about the factory used last", async () => {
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

describe("the command to pause doesn't show", () => {
	/** Opens the menu once `ready` shows: what the command needs to know is read by then. */
	const offeredOnce = async (ready: string | RegExp, options: Parameters<typeof shown>[1], now = state()) => {
		on = await shown(now, { commandMenu: true, ...options });
		await on.page.screen.findByText(ready);
		await on.page.user.keyboard("{Control>}k{/Control}");
		await on.page.screen.findAllByRole("option");
		return isOffered();
	};

	it("to a reader who may only look", async () => {
		assert.deepEqual(await offeredOnce("Nothing here yet", { ticks: VIEWER }), false);
	});

	it("without a factory", async () => {
		const options = { address: `/?app=${FactoryApp}`, factories: [] };
		assert.deepEqual(await offeredOnce(/Ask an owner of this Pi/, options), false);
	});

	it("where it would do nothing: paused already", async () => {
		assert.equal(await offeredOnce("Off", { ticks: PARTICIPANT }, state({ preset: "off" })), false);
	});
});
