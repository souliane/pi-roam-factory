// A page test that is wrong ends soon and says why (`plugins/shared/test/red-page.ts`).

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { getConfig, waitFor } from "@testing-library/dom";
import { GIVES_UP_MS } from "../../shared/test/red-page.ts";
import { type Shown, shown, state } from "./page-kit.tsx";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const settingsRow = async () => {
	on = await shown(state(), { part: "settings" });
	return on.page.screen.findByText("Delete sessions after");
};

it("names an element that isn't what was expected, instead of writing it out", async () => {
	const row = await settingsRow();
	const says = (compare: () => void, message: string) => assert.throws(compare, { name: "AssertionError", message });
	says(() => assert.equal(row, null), "It is <span> “Delete sessions after”, not null.");
	says(() => assert.deepEqual([row], []), "It is [<span> “Delete sessions after”], not [].");
	says(() => assert.equal(row, null, "It should be gone."), "It should be gone.");
	assert.equal(row, row);
	assert.deepEqual([row], [row]);
	says(() => assert.equal(row, document.body), `It is <span> “Delete sessions after”, not <body> “${bodyWords()}…”.`);
});

const bodyWords = () => document.body.textContent.replaceAll(/\s+/g, " ").trim().slice(0, 60);

it("gives a wait up that never comes true, with what it looked for", async () => {
	await settingsRow();
	assert.equal(getConfig().asyncUtilTimeout, GIVES_UP_MS);
	await assert.rejects(on!.page.screen.findByText("Never there", {}, { timeout: 200 }), /Never there/);
	await assert.rejects(
		waitFor(() => assert.equal(document.querySelector("section") !== null, false), { timeout: 200 }),
		/Expected values to be strictly equal/,
	);
});
