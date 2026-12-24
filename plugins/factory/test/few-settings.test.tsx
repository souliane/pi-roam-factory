// The settings of a factory are few: each row of its page and each key of its file stands in a list that doesn't grow
// unasked.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import { CHANGED, keysOf, listed, rowsIn } from "../../shared/test/few-settings.ts";
import { FactoryFile } from "../code.ts";
import { PLACE, type Shown, shown, state, THING } from "./page-kit.tsx";
import { repository, SETTINGS } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

it("has the rows on its page that the list says", async () => {
	// The fullest page: a place of its own, a set of skills, a private repository, and something that is not as shipped.
	const skill = { name: "style", description: "How we write.", requires: [], problem: null, paths: ["*.md"] };
	const set = { repository: "acme/skills", commit: "a".repeat(40), looking: false, failure: null, newer: null };
	const repositories = [repository("acme/shop", { public: false })];
	const settings = { ...SETTINGS, keepDays: 7 };
	on = await shown(state({ skillSets: [{ ...set, skills: [skill] }], settings, repositories }), {
		part: "settings",
		ownPlace: true,
		address: `/w/pi/${PLACE}/t/${THING}/settings`,
	});
	const { user } = on.page;
	await waitFor(() => assert.ok(document.querySelector("[data-factory-settings]") !== null));
	const rows = await rowsIn(document.querySelector("[data-factory-settings]")!, (fold) => user.click(fold));
	assert.deepEqual(rows, listed("factory: page", rows), CHANGED);
});

it("has the keys in its file that the list says", () => {
	const keys = keysOf(FactoryFile);
	assert.deepEqual(keys, listed("factory: factory.json", keys), CHANGED);
});
