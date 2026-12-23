// What the card about a failing setup says first.
import assert from "node:assert/strict";
import { it } from "node:test";
import { type EpochMs, epochPlus, NO_TIME } from "@earendil-works/pi-roam/v1";
import { setupCard } from "../setup-card.ts";

const at: EpochMs = epochPlus(NO_TIME, 3_600_000);
const now = { cause: "No room.", base: "c2", why: ".factory/setup ended with code 1.\n\nNo room.", at };
const paragraphs = (...given: Parameters<typeof setupCard>) => setupCard(...given).text.split("\n\n");

it("the first time it is the cause, and the agent is the first choice", () => {
	assert.equal(paragraphs("acme/shop", now, undefined)[0], "acme/shop: No room.");
	assert.deepEqual(setupCard("acme/shop", now, undefined).choices, [
		"Let an agent repair it",
		"Try again",
		"Start without it",
	]);
});

it("after a try it is what came of that, and what had changed", () => {
	const [first, second] = paragraphs("acme/shop", now, { at, cause: "No network.", base: "c1" });
	assert.match(first ?? "", /^Tried again at \d\d:(00|15|30|45) \S+: another error now\. acme\/shop: No room\.$/);
	assert.match(second ?? "", / The repository had changed since the try before\.$/);
	const [, unknown] = paragraphs("acme/shop", now, { at, cause: "No room.", base: "" });
	assert.doesNotMatch(unknown ?? "", /changed/, "nothing is said that isn't known");
});
