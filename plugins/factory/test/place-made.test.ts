// A place of the factory's own in a real Chromium on a phone: a person without a factory opens the app, makes one with
// the one step, and is in the factory. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { FactoryApp } from "../factories.ts";
import { FactoryPlace } from "../place.ts";

it("is made with one step from the app, and opens on its factory", {
	skip: BROWSER_SKIP,
	timeout: 120_000,
}, async () => {
	const page = await openPage({ plugins: [REPOSITORY, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		mkdirSync(join(server.home, "clones"), { recursive: true });
		// The step fills in the first model there is.
		await server.host.root(async (ctx) => {
			const workspace = await (await ctx.get(Things, {})).pi({}, ctx);
			await testModelProvider(server, { workspace, by: page.as, script: ["Done."] }, ctx);
		}, context);
		await page.open(`/?app=${FactoryApp}`);
		await browser.click("[data-factory-none] button");
		await browser.wait(`document.querySelector('[data-things-make-step="${FactoryPlace.name}"]')`);
		// The folder: Pi's own picker, a typed path taken as it is.
		await browser.click("[data-things-make-step] [data-sessions-location]");
		await browser.wait(`document.activeElement?.matches("input, textarea")`);
		await browser.call("Input.insertText", { text: join(server.home, "clones") });
		// Enter takes the marked one, and the list is there a moment before one is marked.
		await browser.wait(`document.querySelector("[role=option][data-highlighted]")?.textContent.includes("clones")`);
		await browser.enter();
		await browser.wait(
			`document.querySelector("[data-things-make-step] [data-sessions-location]")?.textContent.includes("clones")`,
		);
		await browser.evaluate(`[...document.querySelectorAll("[data-things-make-step] label")]
			.find((label) => label.textContent.startsWith("Off")).setAttribute("data-test-press", "")`);
		await browser.click("[data-test-press]");
		await browser.evaluate(`[...document.querySelectorAll("[data-things-make-step] button")]
			.find((button) => button.textContent === "Make").setAttribute("data-test-make", "")`);
		await browser.click("[data-test-make]");
		await browser.wait(`document.querySelector('[data-factory-app] [data-factory-view="board"]')`);
		assert.match(await browser.evaluate<string>("location.search"), new RegExp(`app=${FactoryApp}`));
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
