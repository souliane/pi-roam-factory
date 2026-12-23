// The pages about skills: the sets in the settings, those of a step, and the notice when a required one is missing.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor, within } from "@testing-library/dom";
import type { SkillSet } from "../skill-sync.ts";
import type { GivenTo } from "../step-history.ts";
import { stepsOf } from "../step-members.ts";
import { unset } from "../step-store.ts";
import type { SkillName } from "../steps.ts";
import { type Shown, shown, state } from "./page-kit.tsx";
import { ago, item, SETTINGS } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const skill = (name: string, over: Partial<SkillSet["skills"][number]> = {}) => ({
	name,
	description: `How ${name} is done.`,
	requires: [],
	problem: null,
	fits: [],
	...over,
});

const SET: SkillSet = {
	repository: "acme/skills",
	commit: "a".repeat(40),
	looking: false,
	failure: null,
	skills: [
		skill("ac-django", { fits: ["manage.py"] }),
		skill("style"),
		skill("broken", { problem: "broken/SKILL.md, line 2: a colon stands in it without quotes around the whole" }),
	],
	newer: null,
};

async function open(now = state({ skillSets: [SET] }), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { ...options, part: "settings" });
	await on.page.screen.findByText("Agents at once");
	return on;
}

const press = async (name: string | RegExp) =>
	on!.page.user.click(await on!.page.screen.findByRole("button", { name }));

describe("the sets of skills", () => {
	it("are added by name or address, and show their skills with what is wrong", async () => {
		const { page, sent } = await open();
		await page.user.type(
			await page.screen.findByRole("textbox", { name: "Add a set" }),
			"https://github.com/acme/more{Enter}",
		);
		await waitFor(() => assert.deepEqual(sent(), [["addSkillSet", { repository: "acme/more" }]]));
		assert.equal(page.screen.queryByText(/^The order counts:/), null);
		await press(/^acme\/skills/);
		await page.screen.findByText("Read where there is manage.py");
		await page.screen.findByText("broken/SKILL.md, line 2: a colon stands in it without quotes around the whole");
		assert.equal(
			(await page.screen.findByRole("link", { name: "See the set as of then" })).getAttribute("href"),
			`https://github.com/acme/skills/tree/${"a".repeat(40)}`,
		);
	});

	it("say what a newer one changes before it is taken", async () => {
		const newer = { commit: "b".repeat(40), changed: ["style", "new"] };
		const { page, sent } = await open(state({ skillSets: [{ ...SET, newer }] }));
		await press(/^acme\/skills/);
		await page.screen.findByText(
			/^There is a newer one\. It changes: style and new\. Other files of the set may have changed, too/,
		);
		await press("Take the newer one");
		await waitFor(() =>
			assert.deepEqual(sent(), [["takeNewerSkills", { repository: "acme/skills", commit: newer.commit }]]),
		);
	});

	it("can be put in another order, which counts, and the page says so", async () => {
		const { page, sent } = await open(state({ skillSets: [SET, { ...SET, repository: "acme/more", skills: [] }] }));
		await page.screen.findByText(/^The order counts:/);
		await press(/^acme\/skills/);
		await page.screen.findByRole("button", { name: "Look for a newer one" });
		assert.equal(page.screen.queryByRole("button", { name: "Move up" }), null);
		await press(/^acme\/more/);
		await press("Move up");
		await waitFor(() =>
			assert.deepEqual(sent(), [["orderSkillSets", { repositories: ["acme/more", "acme/skills"] }]]),
		);
	});

	it("are looked at again and taken off the list, after a question", async () => {
		const { page, sent } = await open();
		await press(/^acme\/skills/);
		await press("Look for a newer one");
		await press("Remove the set");
		await page.screen.findByText("Agents that have to read a skill of it can't start then.");
		const buttons = await page.screen.findAllByRole("button", { name: "Remove the set" });
		await page.user.click(buttons.at(-1)!);
		const one = { repository: "acme/skills" };
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["lookAtSkillSet", one],
				["removeSkillSet", one],
			]),
		);
	});

	it("say why one can't be fetched, and are only looked at by who may not change them", async () => {
		const failed = { ...SET, commit: null, skills: [], failure: "There is no repository acme/skills on GitHub." };
		const { page } = await open(state({ skillSets: [failed] }), { ticks: ["read"] });
		await press(/^acme\/skills/);
		assert.ok((await page.screen.findAllByText(failed.failure)).length > 0);
		assert.equal(page.screen.queryByRole("button", { name: "Look for a newer one" }), null);
	});

	it("tell where a skill has to be read", async () => {
		const { page, sent } = await open();
		await press(/^acme\/skills/);
		await press(/^style/);
		await page.screen.findByText("How style is done.");
		const field = await page.screen.findByRole("textbox", { name: "Has to be read where there is" });
		await page.user.type(field, "a file{Enter}");
		await page.screen.findByText("Write names of files, with commas between them and without spaces.");
		await page.user.clear(field);
		await page.user.type(field, "*.css, web/*.ts{Enter}");
		await waitFor(() =>
			assert.deepEqual(sent(), [["changeSkillFits", { skill: "style", fits: ["*.css", "web/*.ts"] }]]),
		);
	});
});

describe("the skills of a step", () => {
	const chosen = (skills: string[]) => stepsOf([{ ...unset("review"), skills: skills as SkillName[] }], SETTINGS);

	it("of every step have nothing to go back to", async () => {
		const { page } = await open();
		const all = document.querySelector<HTMLElement>('[data-factory-step-settings="default"]')!;
		await page.user.click(within(all).getAllByRole("button")[0]!);
		await page.user.click(await within(all).findByRole("button", { name: /^Skills/ }));
		await page.screen.findByRole("checkbox", { name: /style/ });
		assert.equal(page.screen.queryByRole("button", { name: "As in every step" }), null);
	});

	it("are picked from those of the sets, and go back to those of every step", async () => {
		const { page, sent } = await open(state({ skillSets: [SET], steps: chosen(["gone"]) }));
		const review = document.querySelector<HTMLElement>('[data-factory-step-settings="review"]')!;
		await page.user.click(within(review).getAllByRole("button")[0]!);
		await page.user.click(await within(review).findByRole("button", { name: /^Skills/ }));
		await page.screen.findByText("No set has it: agents of this step can't start.");
		await page.user.click(await page.screen.findByRole("checkbox", { name: /style/ }));
		await waitFor(() => assert.deepEqual(sent(), [["changeStep", { step: "review", skills: ["gone", "style"] }]]));
		await page.user.click(await page.screen.findByRole("checkbox", { name: /gone/ }));
		await waitFor(() => assert.deepEqual(sent().at(-1), ["changeStep", { step: "review", skills: [] }]));
		await press("As in every step");
		await waitFor(() => assert.deepEqual(sent().at(-1), ["changeStep", { step: "review", skills: null }]));
	});
});

it("a line's sheet says which skills each agent had, and from which commit", async () => {
	const from = { set: "acme/skills", commit: SET.commit! };
	const given: GivenTo[] = [
		{ run: "r0", task: "check", at: ago(200), skills: [{ name: "style", why: "always", ...from }] },
		{ run: "r1", task: "code", at: ago(90), skills: [{ name: "style", why: "always", ...from }] },
		{
			run: "r2",
			task: "review",
			at: ago(5),
			skills: [
				{ name: "ac-django", why: "fits", ...from },
				{ name: "style", why: "offered", ...from },
			],
		},
	];
	on = await shown(state({ board: [item(12, "findings")] }), { given });
	await press("More about acme/shop #12");
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	const region = await on.page.screen.findByRole("region", { name: "Skills its agents had" });
	const lines = [...region.querySelectorAll("li")].map((each) => each.textContent);
	assert.deepEqual(lines, [
		"5 minutes ago: ReviewingHad to read: ac-django.Could look up: style.acme/skills at aaaaaaa",
		"1 hour ago: BuildingHad to read: style.acme/skills at aaaaaaa",
		"3 hours ago: CheckingHad to read: style.acme/skills at aaaaaaa",
	]);
});

it("work that waits for a skill says so on top, once, with the way to the settings", async () => {
	const why = "The required skill style can't be loaded: no set has it.";
	const rows = [7, 8].map((number) => item(number, "found", { waits: "skills", busy: why }));
	on = await shown(state({ board: rows }));
	const notice = await on.page.screen.findByText(/^Work waits, since an agent has no skill it has to read:/);
	assert.equal(notice.textContent?.split(why).length, 2);
	assert.ok(within(notice).getByRole("link", { name: "Open the settings" }));
});
