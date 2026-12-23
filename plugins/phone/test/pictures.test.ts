// Both settings in a real browser over a real server, on a phone and a desktop, light and dark: each fits its width, and
// the link in a message opens the Inbox. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN; with FACTORY_PICTURES the
// pictures go to that folder.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type ThingId, until } from "@earendil-works/pi-roam/v1";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { PhoneServerKind } from "../contract.ts";
import { PhoneStore } from "../store.ts";

const PICTURES = process.env.FACTORY_PICTURES;
const SIZES = { phone: PHONE, desktop: DESKTOP } as const;

it("fits a phone and a desktop, light and dark", { skip: BROWSER_SKIP, timeout: 240_000 }, async () => {
	const page = await openPage({ plugins: [REPOSITORY], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const { pi, thing } = await server.host.root(async (ctx) => {
			const kind = await ctx.get(OneThing, { kind: PhoneServerKind.name });
			const found = (await until(kind.thing, (one) => one !== "", ctx)) as ThingId;
			const store = await ctx.get(PhoneStore, {});
			await store.setSender({ thing: found, address: "https://ntfy.example.com", token: "" }, ctx);
			await store.setTopic({ person: page.as.person, topic: "a-long-topic-nobody-guesses-7Qx2" }, ctx);
			return { pi: await (await ctx.get(Things, {})).pi({}, ctx), thing: found };
		}, context);
		const pages = [
			["server", `/w/${pi}/t/${thing}/settings`, "[data-phone-server]"],
			["mine", "/?modal=pi.chrome.me/phone", "[data-my-phone]"],
		] as const;
		const picture = async (name: string) => {
			const wider = await browser.evaluate<number>(
				"document.documentElement.scrollWidth - document.documentElement.clientWidth",
			);
			assert.equal(wider, 0, `${name} fits its width`);
			if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, `phone-${name}.png`));
		};
		for (const [size, viewport] of Object.entries(SIZES))
			for (const scheme of ["light", "dark"] as const) {
				await browser.size(viewport);
				await browser.colorScheme(scheme);
				for (const [name, at, there] of pages) {
					await page.open(at);
					await browser.settled(there);
					await picture(`${name}-${size}-${scheme}`);
				}
			}
		await page.open(`/w/${pi}/-/~inbox?app=pi.coding.app`);
		await browser.wait(`document.body.innerText.includes("Requests from your agents")`);
		await picture("inbox");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
