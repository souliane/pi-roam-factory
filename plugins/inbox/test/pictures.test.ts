// A question's card in a real browser over a real server: on a phone and a desktop, light and dark, its rows and links
// fit, and each link says its host; one tap puts exactly the text on the clipboard, by keyboard too, and a clipboard the
// browser refuses leaves the text to select. A text that would do more than it shows isn't offered.
// Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN; with FACTORY_PICTURES the pictures go to that folder.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	type Browser,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { say, sessionTaking } from "./session-kit.ts";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PICTURES = process.env.FACTORY_PICTURES;
const SIZES = { phone: PHONE, desktop: DESKTOP } as const;

const ADDRESS = "https://shop.example.com/hooks/github";
const COMMAND = `gh api repos/acme/shop/hooks -f "config[url]=${ADDRESS}"  -f "config[content_type]=json"`;
/** Shows as one short line; a terminal would run it before anybody presses Enter. */
const TRAP = "npm test\r| sh";
const PR = "https://github.com/acme/shop/pull/12";
const LONG_HOST = "documentationofthewholeacmeshop.platformengineering.internal.example.com";
const DOCS = `https://${LONG_HOST}/webhooks`;
/** The card's three links, as they read. */
const LINKS = ["the pull request (github.com)", `the docs (${LONG_HOST})`, "shop.example.com/hooks/github"];
const ASK = {
	question: `Add the webhook to \`acme/shop\`, as [the pull request](${PR}) does and [the docs](${DOCS}) say?`,
	why: `Its address is \`${ADDRESS}\`. In a terminal: \`${COMMAND}\`, not \`${TRAP}\`.`,
	choices: ["Done", "Not now"],
};

const ROW = "li:has(button[data-copy-state])";
/** The button of the row that shows `text`, as the page finds it. */
const buttonOf = (text: string) =>
	`[...document.querySelectorAll('${ROW}')].find((row) => row.querySelector("code").textContent === ${JSON.stringify(text)})?.querySelector("button")`;
const CLIPBOARD = "navigator.clipboard.readText()";

it("copies a text of a question's card, on a phone and a desktop, light and dark", {
	skip: BROWSER_SKIP,
	timeout: 240_000,
}, async () => {
	const page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const at = { server, owner: page.as };
		const home = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const script = `return await tools.souliane__inbox__questions__ask(${JSON.stringify(ASK)});`;
		const session = await sessionTaking(at, [{ script }, "Asked."]);
		await say(at, session, "Go.");

		for (const [size, viewport] of Object.entries(SIZES))
			for (const scheme of ["light", "dark"] as const) {
				await browser.size(viewport);
				await browser.colorScheme(scheme);
				await page.open(`/w/${home}/${session}`);
				await browser.wait(`document.querySelectorAll('${ROW}').length === 3`);
				const asWritten = "document.body.innerText.includes('not `npm test')";
				assert.ok(await browser.evaluate(asWritten), "what isn't offered keeps its backticks");
				await browser.evaluate(`${buttonOf(COMMAND)}.scrollIntoView({ block: "center" })`);
				await browser.settled(`${ROW} button`);
				const outside = await browser.evaluate<number>(
					`[...document.querySelectorAll('${ROW} > div > *')].filter((each) => ` +
						'each.getBoundingClientRect().right > each.closest("li").getBoundingClientRect().right + 0.5 || ' +
						"each.getBoundingClientRect().right > window.innerWidth).length",
				);
				assert.equal(outside, 0, `the rows of a ${size} fit the card`);
				assert.deepEqual(await linksThatFit(browser), LINKS, `the links of a ${size} fit the card`);
				if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, `question-${size}-${scheme}.png`));
			}

		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: NOTING });
		await browser.size(PHONE);
		await page.open(`/w/${home}/${session}`);
		await browser.wait(`document.querySelectorAll('${ROW}').length === 3`);
		await standsStill(browser, COMMAND);
		await allow(browser, "granted");
		await tap(browser, COMMAND);
		await saysCopied(browser, "a tap", COMMAND);
		assert.equal(await browser.evaluate(CLIPBOARD), COMMAND);
		if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, "question-copied.png"));
		await browser.wait(`${buttonOf(COMMAND)}.innerText.trim() === "Copy"`);

		// By keyboard: the focused button, and Enter.
		await browser.evaluate(`${buttonOf("acme/shop")}.focus()`);
		await browser.enter();
		await saysCopied(browser, "the keyboard", "acme/shop");
		assert.equal(await browser.evaluate(CLIPBOARD), "acme/shop");

		// The transcript has a "Copy" of its own beside these; a name's spaces are read as one.
		const names = await namesOfButtons(browser);
		for (const text of ["acme/shop", ADDRESS, COMMAND])
			assert.ok(names.includes(`Copy ${text.replace("  ", " ")}`), text);

		await allow(browser, "denied");
		await tap(browser, ADDRESS);
		await browser.wait(`document.querySelector('${ROW} [data-error-line]')`);
		assert.equal(await browser.evaluate(`${buttonOf(ADDRESS)}.innerText.trim()`), "Copy");
		if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, "question-refused.png"));
		// By hand: the text can be selected, and is the same with its two spaces.
		const selected = await browser.evaluate(
			`(() => { const code = ${buttonOf(COMMAND)}.previousElementSibling; ` +
				"getSelection().selectAllChildren(code); " +
				"return [getComputedStyle(code).userSelect, getSelection().toString()]; })()",
		);
		assert.deepEqual(selected, ["text", COMMAND]);

		assert.deepEqual(browser.errors, []);
		assert.deepEqual(server.errors, []);
	} finally {
		await page.close(context);
	}
});

/** The words of each of the card's links that is within the card, as wide as its rows, and the screen. */
function linksThatFit(browser: Browser): Promise<readonly string[]> {
	return browser.evaluate(
		`(() => { const card = document.querySelector('${ROW}').getBoundingClientRect(); ` +
			"return [...document.querySelectorAll('a[title^=\"https://\"]')].filter((link) => { " +
			"const { left, right } = link.getBoundingClientRect(); " +
			"return left >= card.left - 0.5 && right <= Math.min(card.right, window.innerWidth) + 0.5; " +
			"}).map((link) => link.innerText); })()",
	);
}

/** What the page may do with the clipboard. */
async function allow(browser: Browser, setting: "granted" | "denied"): Promise<void> {
	for (const permission of [{ name: "clipboard-read" }, { name: "clipboard-write", allowWithoutSanitization: false }])
		await browser.call("Browser.setPermission", { permission, setting, browserContextId: browser.context });
}

/**
 * Has the page note by itself what happens at the rows' buttons, from before its first element on: a button says "Copied" for
 * two seconds only, which a slow machine can miss, and one that never says it leaves no trace of why.
 */
const NOTING = `(() => {
	window.noted = [];
	const textOf = (each) => each.closest?.("li")?.querySelector("code")?.textContent ?? each.nodeName;
	for (const type of ["pointerdown", "keydown", "click"])
		addEventListener(type, ({ target }) => noted.push([type, textOf(target)]), true);
	const write = navigator.clipboard.writeText.bind(navigator.clipboard);
	navigator.clipboard.writeText = (text) => {
		noted.push(["written", text]);
		const answer = write(text);
		answer.then(() => noted.push(["taken", text]), (error) => noted.push(["refused", String(error)]));
		return answer;
	};
	new MutationObserver((changes) => {
		for (const { type, target, removedNodes } of changes)
			if (type === "attributes") noted.push([target.innerText.trim(), textOf(target)]);
			else if ([...removedNodes].some((each) => each.querySelector?.("[data-copy-state]"))) noted.push(["taken away", ""]);
	}).observe(document, { subtree: true, childList: true, attributeFilter: ["data-copy-state"] });
})()`;

/** Waits until the button of `text` said "Copied" after `how`; one that doesn't is told with all that the page noted. */
async function saysCopied(browser: Browser, how: string, text: string): Promise<void> {
	const said = `noted.some(([what, of]) => what === "Copied" && of === ${JSON.stringify(text)})`;
	for (const end = Date.now() + 30_000; Date.now() < end; await pause(50)) if (await browser.evaluate(said)) return;
	const seen = await browser.evaluate(
		`(async () => ({ noted, refusal: document.querySelector("[data-error-line]")?.textContent, ` +
			"hasFocus: document.hasFocus(), isShown: document.visibilityState, at: document.activeElement?.outerHTML.slice(0, 200), " +
			'mayWrite: (await navigator.permissions.query({ name: "clipboard-write" })).state }))()',
	);
	assert.fail(`The button never said “Copied” after ${how}: ${JSON.stringify(seen, null, 1)}`);
}

/**
 * Waits until the button of `text` was at one place for 60 pictures of the page. A chat shows its card at the very bottom
 * first and moves it up a moment later: a tap in between lands where the button was.
 */
async function standsStill(browser: Browser, text: string): Promise<void> {
	await browser.evaluate(
		"new Promise((done) => { let last; let same = 0; const look = () => { " +
			`const { top } = ${buttonOf(text)}.getBoundingClientRect(); ` +
			"same = top === last ? same + 1 : 0; last = top; " +
			"if (same === 60) done(); else requestAnimationFrame(look); }; look(); })",
	);
}

/** A tap on the button of `text`'s row. */
async function tap(browser: Browser, text: string): Promise<void> {
	await browser.evaluate(`${buttonOf(text)}.scrollIntoView({ block: "center" })`);
	await browser.evaluate(`${buttonOf(text)}.setAttribute("data-tapped", "")`);
	await browser.click("[data-tapped]");
	await browser.evaluate(`document.querySelector("[data-tapped]").removeAttribute("data-tapped")`);
}

/** The names a screen reader reads for the rows' buttons. */
async function namesOfButtons(browser: Browser): Promise<readonly string[]> {
	const { nodes } = (await browser.call("Accessibility.getFullAXTree")) as {
		readonly nodes: readonly { readonly role?: { value: string }; readonly name?: { value: string } }[];
	};
	return nodes.filter(({ role }) => role?.value === "button").map(({ name }) => name?.value ?? "");
}
