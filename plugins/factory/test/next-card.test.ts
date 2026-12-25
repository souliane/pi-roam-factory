// Two cards to merge in Pi's own Inbox, in a real browser: once one is answered the Inbox shows the other by itself, with
// its button at the same place. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.

import assert from "node:assert/strict";
import { it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context, type RequestId, until } from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { FactoryQuestion } from "../question.ts";

for (const [size, viewport] of [
	["a phone", PHONE],
	["a desktop", DESKTOP],
] as const)
	it(`takes no press meant for the card before it, on ${size}`, { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
		const page = await openPage({ plugins: [REPOSITORY], as: owner, viewport }, context);
		try {
			const { browser, server } = page;
			const asked = new Map<RequestId, number>();
			const pi = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const workspace = await things.pi({}, ctx);
				for (const number of [12, 13]) {
					const url = `https://github.com/acme/shop/pull/${number}`;
					const input = {
						card: "merge" as const,
						repository: "acme/shop",
						text: `Merge #${number} “Round the total up” into main?`,
						choices: ["Merge", "Not now"],
						links: [{ label: `acme/shop #${number}`, url }],
					};
					const by = { kind: "person", person: page.as.person } as const;
					const card = { workspace, input, why: "It is ready.", by, key: `card-${number}` };
					asked.set((await raiseAsServer(things, FactoryQuestion, card, ctx)).request, number);
				}
				return workspace;
			}, context);
			const merged = () =>
				server.host.root(async (ctx) => {
					const numbers: number[] = [];
					for (const [request, number] of asked) {
						const { outcome } = await ctx.get(RequestOutcomeOf, { request });
						if ((await until(outcome, () => true, ctx)).kind === "resolved") numbers.push(number);
					}
					return numbers;
				}, context);
			/** The button that merges, once it takes a press. */
			const button = `[...document.querySelectorAll("[data-factory-question] button")]
				.find((each) => each.textContent.startsWith("Merge") && !each.disabled)`;
			const numberIn = async (words: string) => Number((await browser.evaluate<string>(words)).replace(/\D/g, ""));
			await page.open(`/w/${pi}/-/~inbox?app=pi.coding.app`);
			// From the list, not by its address: only there the Inbox goes on to the next one.
			await browser.click("[data-coding-inbox-row]");
			await browser.wait(button);
			await browser.settled("[data-factory-question] button");
			const first = await numberIn(`${button}.textContent`);
			const { x, y } = await browser.evaluate<{ x: number; y: number }>(`(() => {
				const box = ${button}.getBoundingClientRect();
				return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
			const press = async () => {
				for (const type of ["mousePressed", "mouseReleased"])
					await browser.call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
			};
			const under = `document.elementFromPoint(${x}, ${y}).closest("button")?.textContent ?? ""`;

			await press();
			const next = [...asked.values()].find((each) => each !== first)!;
			await browser.wait(`(${under}).endsWith("#${next}")`);
			for (const from = Date.now(); Date.now() - from < 1000; await pause(50)) await press();
			assert.deepEqual(await merged(), [first]);

			await browser.wait(button);
			await press();
			await browser.wait(`!document.querySelector("[data-factory-question] button")`);
			assert.deepEqual((await merged()).toSorted(), [12, 13]);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close(context);
		}
	});
