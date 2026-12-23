// The whole plugin in a real Chromium on a phone: a person makes a factory, finds the way to start it, and switches it
// on. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.

import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	ids,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { FactoryView } from "../view-route.ts";

it("starts with every loop off, and is switched on by a press", { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
	const page = await openPage({ plugins: [REPOSITORY, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const at = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const by = { kind: "person", person: page.as.person } as const;
			const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: ["Done."] }, ctx);
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } } as const;
			const { thing } = await makeThing(things, FactoryKind, { workspace: pi, name: "Factory", input, by }, ctx);
			return `/w/${pi}/t/${thing}`;
		}, context);
		await page.open(`${at}?view=${FactoryView}`);
		await browser.wait(`document.querySelector('[data-factory-preset="off"][aria-pressed="true"]')`);
		await browser.click('[data-factory-preset="reviews"]');
		await browser.wait(`document.querySelector('[data-factory-preset="reviews"][aria-pressed="true"]')`);
		await page.open(`${at}/-/loops?view=${FactoryView}`);
		await browser.wait(`document.querySelector('[data-factory-loop="review"] [role="switch"][aria-checked="true"]')`);
		assert.equal(
			await browser.evaluate(`document.querySelectorAll('[role="switch"][aria-checked="true"]').length`),
			1,
		);
		await page.open(`${at}/settings`);
		await browser.wait(`document.querySelector("[data-factory-settings]")`);
		// Pi's own setting is one press away; chosen there, Pi opens with the factory, and the Inbox is one press further.
		const press = async (words: string) => {
			await browser.wait(
				`[...document.querySelectorAll("button, a")].some((each) => each.textContent === ${JSON.stringify(words)})`,
			);
			await browser.evaluate(`document.querySelector("[data-test-press]")?.removeAttribute("data-test-press");
				[...document.querySelectorAll("button, a")].find((each) => each.textContent === ${JSON.stringify(words)})
				.setAttribute("data-test-press", "")`);
			await browser.click("[data-test-press]");
		};
		await press("Start app");
		// Dictate's line above it comes once it knows that no speech server answers, and moves the row away from a press.
		await browser.wait(`document.body.textContent.includes("show once a speech server answers")`);
		await browser.click("[data-start-app]");
		await browser.click(`[data-pick-option="${FactoryApp}"]`);
		await browser.wait(`document.querySelector("[data-start-app]")?.textContent.includes("Factory")`);
		await page.open("/");
		await browser.wait(`document.querySelector('[data-factory-app] [data-factory-view="board"]')`);
		await press("Inbox");
		await browser.wait(`document.querySelector("[data-coding-inbox]")`);
		// Among the apps of Cmd+K's Switch app.
		const key = { key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 };
		await browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...key });
		await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...key });
		await browser.wait(`document.activeElement?.matches("input, textarea")`);
		await browser.call("Input.insertText", { text: "Switch app" });
		await browser.wait(
			`[...document.querySelectorAll("[role=option]")].some((each) => each.textContent.startsWith("Switch app"))`,
		);
		await browser.enter();
		await browser.wait(
			`[...document.querySelectorAll("[role=option]")].some((each) => each.textContent.trim() === "Factory")`,
		);
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(server.errors, []);
	} finally {
		await page.close(context);
	}
});
