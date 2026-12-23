// The status line in a real browser over a real server, with a factory's part: in the title bar of a phone and a desktop,
// light and dark, closed and open. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN; with FACTORY_PICTURES the pictures
// go to that folder.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind } from "../../factory/contract.ts";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { type StatusId, StatusKind } from "../contract.ts";
import { StatusStore } from "../readings.ts";

const PICTURES = process.env.FACTORY_PICTURES;
const SIZES = { phone: PHONE, desktop: DESKTOP } as const;

/** What a place that tells the allowance says now, for two sign-ins. */
function usage(): string {
	const observed_at = new Date().toISOString();
	const reset = Math.floor(Date.now() / 1000) + 3 * 86_400;
	const login = (label: string, utilization: number) => ({
		label,
		models: { large: { observed_at, seven_day: { utilization, reset } } },
	});
	return JSON.stringify({ generated_at: observed_at, logins: [login("ada", 0.95), login("shop", 0.9)] });
}

it("fits a phone and a desktop, light and dark", { skip: BROWSER_SKIP, timeout: 240_000 }, async () => {
	const folder = mkdtempSync(join(tmpdir(), "status-"));
	writeFileSync(join(folder, "usage.json"), usage());
	const page = await openPage({ plugins: [REPOSITORY], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const workspace = await things.pi({}, ctx);
			const by = { kind: "person", person: page.as.person } as const;
			await makeThing(things, FactoryKind, { workspace, name: "Factory", input: {}, by }, ctx);
			const { thing } = await ctx.get(OneThing, { kind: StatusKind.name });
			const line = thing.value as StatusId;
			await (await ctx.get(StatusStore, {})).readAllowanceFrom({ line, from: join(folder, "usage.json") }, ctx);
		}, context);

		for (const [size, viewport] of Object.entries(SIZES))
			for (const scheme of ["light", "dark"] as const) {
				await browser.size(viewport);
				await browser.colorScheme(scheme);
				await page.open("/");
				await browser.wait(`document.querySelector("[data-status-line]")?.textContent.includes("AI")`);
				await browser.settled("[data-status-line]");
				const wider = await browser.evaluate<number>(
					"document.documentElement.scrollWidth - document.documentElement.clientWidth",
				);
				assert.equal(wider, 0, `the page of a ${size} fits its width`);
				if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, `status-${size}-${scheme}.png`));
				await browser.click("[data-status-line]");
				await browser.settled("[data-status-details]");
				if (PICTURES !== undefined) await browser.screenshot(join(PICTURES, `status-open-${size}-${scheme}.png`));
			}
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		rmSync(folder, { recursive: true, force: true });
	}
});
