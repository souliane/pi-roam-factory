// The pages about skills: the sets in the settings, and the notice when a required one is missing.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor, within } from "@testing-library/dom";
import type { SkillSet } from "../skill-sync.ts";
import type { GivenTo } from "../step-history.ts";
import { type Shown, shown, state } from "./page-kit.tsx";
import { ago, item } from "./sample.ts";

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
	paths: [],
	...over,
});

const SET: SkillSet = {
	repository: "acme/skills",
	commit: "a".repeat(40),
	looking: false,
	failure: null,
	skills: [
		skill("django", { paths: ["manage.py"] }),
		skill("style"),
		skill("older", { paths: null }),
		skill("broken", { problem: "broken/SKILL.md, line 2: a colon stands in it without quotes around the whole" }),
	],
	newer: null,
};

async function open(now = state({ skillSets: [SET] }), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { ...options, part: "settings" });
	await on.page.screen.findByText("Delete sessions after");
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
		assert.ok(page.screen.queryByText(/^In more than one set/) === null);
		await press(/^acme\/skills/);
		await page.screen.findByText("Read where there is manage.py");
		await page.screen.findByText("Not looked at since the update");
		await page.screen.findByText("broken/SKILL.md, line 2: a colon stands in it without quotes around the whole");
		assert.equal(
			(await page.screen.findByRole("link", { name: "See the set as of then" })).getAttribute("href"),
			`https://github.com/acme/skills/tree/${"a".repeat(40)}`,
		);
	});

	it("say what a newer one changes before it is taken", async () => {
		const newer = {
			commit: "b".repeat(40),
			changed: ["style", "new"],
			paths: [{ name: "style", before: [], after: ["*.css", "web/*.ts"] }],
			lost: [
				{ name: "django", why: "django/SKILL.md, line 2: it has no description" },
				{ name: "older", why: null },
			],
		};
		const { page, sent } = await open(state({ skillSets: [{ ...SET, newer }] }));
		await page.screen.findByText("4 skills, as of aaaaaaa. There is a newer one.");
		await press(/^acme\/skills/);
		await page.screen.findByText(
			/^There is a newer one\. It changes: style and new\. Other files of the set may have changed, too/,
		);
		await page.screen.findByText("style: Read where there is *.css, web/*.ts. Before: Offered.");
		const waits = "Work waits where a step always reads it.";
		await page.screen.findByText(
			`django can't be used then: django/SKILL.md, line 2: it has no description. ${waits}`,
		);
		await page.screen.findByText(`older can't be used then: it is no longer in the set. ${waits}`);
		await press("Take the newer one");
		await waitFor(() =>
			assert.deepEqual(sent(), [["takeNewerSkills", { repository: "acme/skills", commit: newer.commit }]]),
		);
	});

	it("say which skills more than one of them has, and which set counts then", async () => {
		const more = { ...SET, repository: "acme/more", skills: [skill("style"), skill("tests")] };
		const { page } = await open(state({ skillSets: [SET, more] }));
		await page.screen.findByText("In more than one set: style. Agents get the one of the upper set.");
		await press(/^acme\/more/);
		await page.screen.findByRole("button", { name: "Look for a newer one" });
		assert.ok(page.screen.queryByRole("button", { name: "Move up" }) === null);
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
		assert.ok(page.screen.queryByRole("button", { name: "Look for a newer one" }) === null);
	});
});

it("a line's sheet says which skills each agent had, and from which commit", async () => {
	const from = { set: "acme/skills", commit: SET.commit! };
	const given: GivenTo[] = [
		{ run: "r1", task: "code", at: ago(90), skills: [{ name: "style", why: "always", ...from }] },
		{
			run: "r2",
			task: "review",
			at: ago(5),
			skills: [
				{ name: "django", why: "fits", ...from },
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
		"5 minutes ago: ReviewingHad to read: django.Could look up: style.acme/skills at aaaaaaa",
		"1 hour ago: BuildingHad to read: style.acme/skills at aaaaaaa",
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
