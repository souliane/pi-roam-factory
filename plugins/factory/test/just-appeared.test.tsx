// How long a card stands on the screen before it takes a press.

import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, it, mock } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import { useTakesPresses } from "../../shared/just-appeared.ts";

let page: PageStandIns;
let show: (request: string) => void;

function Card() {
	const [request, setRequest] = useState("one");
	show = setRequest;
	return <button aria-label="Merge" data-card={request} disabled={!useTakesPresses(request)} type="button" />;
}

const card = (request: string) => document.querySelector<HTMLButtonElement>(`[data-card="${request}"]`);

/** How long the card of `request` takes no press, from when it is there. */
async function waits(request: string): Promise<number> {
	await waitFor(() => assert.ok(card(request) !== null));
	assert.equal(card(request)!.disabled, true);
	const from = performance.now();
	await waitFor(() => assert.equal(card(request)!.disabled, false));
	return performance.now() - from;
}

beforeEach(async () => {
	page = await pageStandIns({}, context);
});
afterEach(async () => {
	mock.restoreAll();
	await page.close(context);
});

it("is two seconds, and as long again for the card that takes its place", async () => {
	page.render(<Card />);
	assert.ok((await waits("one")) > 1800);
	show("two");
	assert.ok((await waits("two")) > 1800);
});

it("counts from when it is drawn: a page in the background draws nothing", async () => {
	const undrawn: FrameRequestCallback[] = [];
	mock.getter(globalThis, "requestAnimationFrame", () => (each: FrameRequestCallback) => undrawn.push(each));
	page.render(<Card />);
	await waitFor(() => assert.ok(undrawn.length > 0));
	await pause(2500);
	assert.equal(card("one")!.disabled, true);
	for (const each of undrawn) each(0);
	assert.ok((await waits("one")) > 1800);
});
