// The list in a real Chromium: an agent makes it, the person opens it beside the chat and works on it, on a phone and on
// a desktop, in light and dark. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { sessionTaking } from "./session-kit.ts";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const ITEMS = [
	{ text: "Choose the name of the shop's new page", state: "asks", waitsFor: "your choice" },
	{
		text: "Merge the store",
		state: "working",
		who: "core",
		doneWhen: "all tests pass",
		links: [{ title: "Pull request 12", url: "https://github.com/acme/shop/pull/12" }],
	},
	{ text: "Write down how the discount for more than ten of one thing works, with an example for each country" },
	{ text: "Pay out", state: "waits", waitsFor: "the bank" },
	{ text: "Look at the old list", state: "done", proof: "commit 1a2b3c4" },
];

let page: OpenedPage | undefined;
afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

for (const [name, viewport] of [
	["phone", PHONE],
	["desktop", DESKTOP],
] as const)
	it(`is opened beside the chat and worked on, on a ${name}`, { skip: BROWSER_SKIP }, async () => {
		const here = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
		page = here;
		const { browser, server } = here;
		const add = `return await tools.souliane__todo__list__add({ items: ${JSON.stringify(ITEMS)} });`;
		const { path } = await sessionTaking(server, here.as, [{ script: add }, "It is on the list."]);
		await here.open(path);
		await browser.wait(`document.querySelector("[data-message]")`);
		await browser.type("[data-message]", "Keep a list, please.");
		await browser.click("[data-composer-send]");
		await browser.wait(`document.querySelector("[data-todo-open]")?.textContent === "1 for you"`);
		await browser.wait(`document.body.textContent.includes("It is on the list.")`);
		await picture(browser, `todo-${name}-chat`);
		assert.ok(Math.abs(Number(await browser.evaluate(APART))) <= 1, "on one line with the model's name");
		await browser.click("[data-todo-open]");
		await browser.wait(`document.querySelectorAll("[data-todo-item]").length === 4`);
		await picture(browser, `todo-${name}-list`);

		await browser.type("[data-todo] form input", "Call the bank");
		await browser.click(`[data-todo] form button[type="submit"]`);
		await browser.wait(`document.querySelectorAll("[data-todo-item]").length === 5`);
		await browser.click(`[data-todo-item="6"] [role="checkbox"]`);
		await browser.wait(`document.querySelectorAll("[data-todo-item]").length === 4`);
		await browser.click(`[data-todo-item="3"] button[aria-expanded]`);
		await browser.wait(`document.querySelector('[data-todo-item="3"] form')`);
		await picture(browser, `todo-${name}-changing`);
		assert.deepEqual(await browser.evaluate(FAULTS), []);
		assert.deepEqual(browser.errors, []);
		assert.deepEqual(server.errors, []);
	});

/** Keeps the page as it looks, in light and dark. */
async function picture(browser: OpenedPage["browser"], name: string): Promise<void> {
	mkdirSync(SHOTS, { recursive: true });
	for (const scheme of ["dark", "light"] as const) {
		await browser.colorScheme(scheme);
		await browser.screenshot(join(SHOTS, `${name}-${scheme}.png`));
	}
}

/** By how many pixels the button's middle stands lower than that of the model's name beside it. */
const APART = `(() => {
	const [button, name] = ["[data-todo-open]", "[data-providers-name]"].map((each) => {
		const { top, height } = document.querySelector(each).getBoundingClientRect();
		return top + height / 2;
	});
	return button - name;
})()`;

/** What sticks out of the list's page, and what is too small for a finger. */
const FAULTS = `(() => {
	const list = document.querySelector("[data-todo]");
	const wide = document.documentElement.scrollWidth > document.documentElement.clientWidth ? ["the page is too wide"] : [];
	const small = [...list.querySelectorAll("button, a, input, [role=checkbox]")]
		.filter((each) => each.getAttribute("aria-hidden") !== "true" && each.tabIndex !== -1)
		.map((each) => [each.getAttribute("aria-label") ?? each.textContent, each.getBoundingClientRect()])
		.filter(([, { height, width }]) => height < 24 || width < 24)
		.map(([name, { width, height }]) => name + ": " + Math.round(width) + " x " + Math.round(height));
	return [...wide, ...small];
})()`;
