// The pages of a list of loops in a real browser over a real server, on a phone and a desktop, light and dark: each fits
// its width. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN; with FACTORY_PICTURES the pictures go to that folder.
import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { LoopsKind, type NewLoop } from "../contract.ts";
import { LoopStore } from "../own.server.ts";
import { FORMER, TEMPLATES } from "../templates.generated.ts";

const PICTURES = process.env.FACTORY_PICTURES;

const LOOPS: NewLoop[] = [
	{
		name: "Press review",
		when: { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00" },
		instruction: TEMPLATES["press-review"] ?? "",
		on: true,
	},
	{ name: "Prices of our competitors", when: { kind: "every", minutes: 240 }, instruction: "Compare the prices." },
	// Two with an older ready-made text: one only offered today's, and one somebody changed.
	{ name: "Tidy issues", when: { kind: "every", minutes: 1440 }, instruction: FORMER["tidy-issues"]?.[0]?.text ?? "" },
	{
		name: "Hunt the shop for bugs",
		when: { kind: "every", minutes: 1440 },
		instruction: (FORMER["bug-hunt"]?.[0]?.text ?? "").replace("a person would", "a customer would"),
	},
];

const SIZES = { phone: PHONE, desktop: DESKTOP } as const;

it("fits a phone and a desktop, light and dark", { skip: BROWSER_SKIP, timeout: 240_000 }, async () => {
	const page = await openPage({ plugins: [REPOSITORY, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(server, { workspace: pi, by: page.as, script: ["Done."] }, context);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const loops = LOOPS.map((loop) => ({ ...loop, model }));
		const at = await server.host.root(async (ctx: Ctx<PiRoamPrincipal>) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: page.as.person } as const;
			const made = { workspace: pi, name: "Loops", input: { loops }, by };
			const { thing } = await makeThing(things, LoopsKind, made, ctx);
			assert.ok(await ctx.get(LoopStore, {}));
			return `/w/${pi}/t/${thing}`;
		}, context);

		const picture = async (name: string) => {
			const wider = await browser.evaluate<number>(
				"document.documentElement.scrollWidth - document.documentElement.clientWidth",
			);
			assert.equal(wider, 0, `${name} fits its width`);
			if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, `${name}.png`));
		};
		for (const [size, viewport] of Object.entries(SIZES))
			for (const scheme of ["light", "dark"] as const) {
				await browser.size(viewport);
				await browser.colorScheme(scheme);
				await page.open(at);
				await browser.wait(`document.querySelectorAll("[data-loop]").length === 4`);
				await browser.settled("[data-loops]");
				await picture(`loops-${size}-${scheme}`);
				for (const [at, name] of ["Tidy issues", "Hunt the shop for bugs"].entries()) {
					await browser.evaluate(
						`document.querySelector('section[aria-label="${name}"]').scrollIntoView({ block: "center" })`,
					);
					await browser.wait(
						`document.querySelector('section[aria-label="${name}"]').innerText.includes("newer text")`,
					);
					await picture(`newer-line-${at + 1}-${size}-${scheme}`);
				}

				await browser.click(`[aria-label="Change: Tidy issues"]`);
				await browser.settled("[data-loop-form]");
				await browser.evaluate(
					`[...document.querySelectorAll("[data-loop-form] button")].find((each) => each.textContent === "Put the newer text here").scrollIntoView({ block: "center" })`,
				);
				await browser.settled("[data-loop-form]");
				await picture(`newer-button-${size}-${scheme}`);
				await page.open(at);
				await browser.settled("[data-loops]");

				await browser.evaluate(
					`[...document.querySelectorAll("[data-loops] button")].find((each) => each.textContent.includes("Ready-made loops")).click()`,
				);
				await browser.settled("[data-loop-template]");
				await picture(`ready-made-${size}-${scheme}`);
				await page.open(at);
				await browser.settled("[data-loops]");

				await browser.click('[aria-label="Change: Press review"]');
				await browser.settled("[data-loop-form]");
				await picture(`loop-form-${size}-${scheme}`);
				await browser.evaluate(`document.querySelector("[data-loop-zone]").scrollIntoView({ block: "center" })`);
				await browser.settled("[data-loop-zone]");
				await picture(`loop-form-when-${size}-${scheme}`);
			}
		// A ready-made one, picked and saved: there once, and said.
		const press = (words: string) =>
			browser.evaluate(
				`[...document.querySelectorAll("button")].find((each) => each.textContent.trim() === ${JSON.stringify(words)}).click()`,
			);
		await browser.size(PHONE);
		await page.open(at);
		await browser.settled("[data-loops]");
		await press("Ready-made loops");
		await browser.settled('[data-loop-template="bug-hunt"]');
		await browser.evaluate(
			`document.querySelector('[data-loop-template="bug-hunt"] button, [data-loop-template="bug-hunt"]').click()`,
		);
		await browser.settled("[data-loop-form]");
		await picture("ready-made-picked");
		await press("Save");
		await browser.wait(`document.querySelectorAll("[data-loop]").length === 5`);
		await browser.wait(`document.querySelector("[data-loop-form], [data-loop-template]") === null`);
		await browser.wait(`document.body.innerText.includes('Saved: "Bug hunt"')`);
		await browser.evaluate(
			`document.querySelector("[data-loops] [role=status]").scrollIntoView({ block: "center" })`,
		);
		await picture("ready-made-saved");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
	}
});
