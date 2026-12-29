// The sets of skills in the settings: a short row each.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import type { SkillSet } from "../skill-sync.ts";
import { type Shown, shown, state } from "./page-kit.tsx";

const SET: SkillSet = { repository: "acme/skills", commit: "a".repeat(40) };

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

async function open(sets = [SET], options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(state({ skillSets: sets }), { ...options, part: "settings" });
	await on.page.screen.findByText("Delete sessions after");
	return on;
}

const press = async (name: string | RegExp) => {
	const { screen, user } = on!.page;
	await user.click(await screen.findByRole("button", { name }));
};

const linkTo = async (name: string) => (await on!.page.screen.findByRole("link", { name })).getAttribute("href");

describe("the sets of skills", () => {
	it("are added by name or address, each with its commit, what it said then and what is newer", async () => {
		const { page, sent } = await open();
		await page.user.type(
			await page.screen.findByRole("textbox", { name: "Add a set" }),
			"https://github.com/acme/more{Enter}",
		);
		await waitFor(() => assert.deepEqual(sent(), [["addSkillSet", { repository: "acme/more" }]]));
		await page.screen.findByText("As of aaaaaaa");
		await press(/^acme\/skills/);
		const at = "https://github.com/acme/skills";
		assert.equal(await linkTo("See the set as of then"), `${at}/tree/${SET.commit}`);
		assert.equal(await linkTo("See what is newer"), `${at}/compare/${SET.commit}...HEAD`);
	});

	it("are taken at the newest, and taken off the list after a question", async () => {
		const { page, sent } = await open();
		await press(/^acme\/skills/);
		await press("Take the newest");
		await press("Remove the set");
		await page.screen.findByText("Agents are offered none of its skills from their next start on.");
		const buttons = await page.screen.findAllByRole("button", { name: "Remove the set" });
		await page.user.click(buttons.at(-1)!);
		const one = { repository: "acme/skills" };
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["takeNewestSkills", one],
				["removeSkillSet", one],
			]),
		);
	});

	it("say when one was never fetched, and are only looked at by who may not change them", async () => {
		const { page } = await open([{ ...SET, commit: null }], { ticks: ["read"] });
		await press(/^acme\/skills/);
		await page.screen.findByText("Not fetched yet");
		assert.ok(page.screen.queryByRole("link", { name: "See what is newer" }) === null);
		assert.ok(page.screen.queryByRole("button", { name: "Take the newest" }) === null);
		assert.ok(page.screen.queryByRole("textbox", { name: "Add a set" }) === null);
	});
});
