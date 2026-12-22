// The pictures of a change on the page: before and after side by side, a page's phone view first, large on a press,
// closed by Back.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor } from "@testing-library/dom";
import type { PictureId } from "../pictures.ts";
import { Pictures } from "../pictures.tsx";
import { type Shown, shown, state, THING } from "./page-kit.tsx";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const id = (name: string) => name as PictureId;
const SEEN = [
	{ page: "/basket", what: "The price with tax", width: 1280, before: id("b1280"), after: id("a1280") },
	{ page: "/thanks", what: "", width: 390, before: null, after: id("t390") },
	{ page: "/basket", what: "The price with tax", width: 390, before: id("b390"), after: id("a390") },
];

it("shows each page before and after, phone first, and one large on a press", async () => {
	on = await shown(state());
	const { page } = on;
	page.render(<Pictures at={{ workspace: ids.workspace("pi"), thing: THING }} seen={SEEN} />);
	await page.screen.findByText("/basket, 390 px wide");
	await waitFor(() => assert.equal(document.querySelectorAll("[data-factory-seen] img").length, 5));
	assert.deepEqual(
		on.sent().map(([, args]) => args),
		["b390", "a390", "b1280", "a1280", "t390"].map((picture) => ({ picture })),
	);
	assert.ok([...document.images].every(({ src }) => src.startsWith("blob:")));
	await page.user.click(
		await page.screen.findByRole("button", {
			name: "Show large: After: /basket, 390 px wide. The price with tax",
		}),
	);
	await page.screen.findByText("Picture 2 of 5");
	page.back();
	await waitFor(() => assert.ok(page.screen.queryByText("Picture 2 of 5") === null));
	await page.screen.findByRole("button", { name: /^Show large: New page: \/thanks/ });
});
