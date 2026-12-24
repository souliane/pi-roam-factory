// The app Factory: which factory it opens on, the list of several, how to make the first one, the way to the rest of Pi,
// and the offer to open Pi with it.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, DefaultApp } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor } from "@testing-library/dom";
import { FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { FactoryPlace } from "../place.ts";
import { PLACE, part, type Shown, shown, state, THING } from "./page-kit.tsx";
import { item, SESSION } from "./sample.ts";

const SHOP = ids.thing("shop", FactoryKind);
const GARDEN = ids.thing("garden", FactoryKind);
const HOME = `/?app=${FactoryApp}`;
const OWNER = { person: ids.person("ada"), name: "Ada", owner: true };
const TWO = [
	{ thing: GARDEN, name: "Garden", board: [] },
	{ thing: SHOP, name: "Shop", board: [item(1, "stuck"), item(2, "asked"), item(3, "building")] },
];

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

async function open(options: Parameters<typeof shown>[1], now = state()): Promise<Shown> {
	on = await shown(now, { address: HOME, ...options });
	await waitFor(() => assert.ok(document.querySelector("[data-factory-app]") !== null));
	return on;
}

const link = async (name: string) => (await on!.page.screen.findByRole("link", { name })) as HTMLAnchorElement;
const listed = () =>
	[...document.querySelectorAll("[data-factory-listed]")].map((row) => row.getAttribute("data-factory-listed"));

describe("the app at home", () => {
	it("shows the only factory at once, in its own view, and its parts change there", async () => {
		const { page } = await open({}, state({ board: [item(12, "building", { building: SESSION })] }));
		await page.screen.findByText("Change 12");
		await page.user.click(await page.screen.findByRole("tab", { name: "Loops" }));
		await waitFor(() => assert.ok(part("view", "loops") !== null));
		assert.match(page.history.url, /app=/);
		assert.ok(page.screen.queryByRole("link", { name: "All factories" }) === null);
	});

	it("leads to a new chat, the sessions and the Inbox, all in the coding app", async () => {
		await open({}, state({ board: [item(12, "building", { building: SESSION })] }));
		for (const [name, piece] of [
			["New chat", /~new/],
			["Sessions", /w\/pi/],
			["Inbox", /~inbox/],
			["Built here: acme/shop #12", new RegExp(SESSION)],
		] as const) {
			const { href } = await link(name);
			assert.match(href, piece);
			assert.match(href, /app=pi\.coding\.app/);
		}
	});

	it("lists several, those with something waiting first", async () => {
		const { page } = await open({ factories: TWO });
		await page.screen.findByText("2 waiting for you. 1 being worked on.");
		await waitFor(() => assert.deepEqual(listed(), [SHOP, GARDEN]));
	});

	it("lists them to an owner too, who reads them in one list", async () => {
		await open({ factories: TWO, start: { as: OWNER } });
		await waitFor(() => assert.deepEqual(listed(), [SHOP, GARDEN]));
	});

	it("opens on the one opened last, with a way back to all", async () => {
		const { page } = await open({ factories: TWO });
		await page.user.click(await page.screen.findByText("Garden"));
		await waitFor(() => assert.ok(part("app", GARDEN) !== null));
		const all = await link("All factories");
		await page.user.click(all);
		await waitFor(() => assert.equal(listed().length, 2));
		page.back();
		page.back();
		await waitFor(() => assert.ok(part("app", GARDEN) !== null, "home opens on the last one now"));
		assert.equal(new URL(page.history.url, "https://pi").pathname, "/");
	});

	it("offers to make the first one to a person who may, with a place of its own where Pi has that", async () => {
		for (const [makes, kinds] of [
			[[FactoryPlace.name, FactoryKind.name], { kinds: [FactoryKind], workspaceKinds: [FactoryPlace] }],
			[[FactoryKind.name], { kinds: [FactoryKind] }],
		] as const) {
			const { page } = await open({ factories: [], makes, start: kinds });
			await page.user.click(await page.screen.findByRole("button", { name: "Make a factory" }));
			await page.screen.findByText("What shall run?");
			assert.equal(
				document.querySelector("[data-things-make-step]")?.getAttribute("data-things-make-step"),
				makes[0],
			);
			await page.close(context);
			on = undefined;
		}
	});

	it("says whom to ask to a person who may make none", async () => {
		const { page } = await open({ factories: [] });
		await page.screen.findByText(/Ask an owner of this Pi/);
		assert.ok(page.screen.queryByRole("button", { name: "Make a factory" }) === null);
	});
});

describe("the app at a factory's address", () => {
	it("shows its settings in the app", async () => {
		const { page } = await open({ address: `/w/pi/t/${THING}/-/~settings?app=${FactoryApp}` });
		await page.screen.findByText("Folder for the clones");
		assert.ok(part("app", THING) !== null);
	});
});

describe("the app in a place of the factory's own", () => {
	const inPlace = { factories: TWO, ownPlace: true, sessions: [SESSION], start: { workspaceKinds: [FactoryPlace] } };

	it("opens on the factory in it, whichever was opened last", async () => {
		await open({ ...inPlace, factories: TWO.slice(0, 1), address: `/w/pi/${PLACE}` });
		await waitFor(() => assert.ok(part("app", GARDEN) !== null));
	});

	it("sends a session on to the coding app, in place of the step", async () => {
		on = await shown(state(), { ...inPlace, address: `/w/pi/${PLACE}/${SESSION}` });
		await waitFor(() => assert.match(on!.page.history.url, /app=pi\.coding\.app/));
		assert.ok(on.page.log.moves.every(({ kind }) => kind !== "push"));
	});
});

describe("opening Pi with it", () => {
	const settings = (options: Parameters<typeof shown>[1]) => shown(state(), { part: "settings", ...options });

	it("is an owner's choice in Pi's own setting, which one press opens", async () => {
		on = await settings({ start: { as: OWNER } });
		assert.match((await link("Start app")).href, /modal=pi\.chrome\.me\/preferences/);
		assert.deepEqual(
			on.page.log.calls.filter(({ contract }) => contract === DefaultApp.name),
			[],
			"nothing chooses it by itself",
		);
	});

	it("isn't told to anybody else", async () => {
		on = await settings({});
		await on.page.screen.findByText("Folder for the clones");
		assert.ok(on.page.screen.queryByRole("link", { name: "Start app" }) === null);
	});
});
