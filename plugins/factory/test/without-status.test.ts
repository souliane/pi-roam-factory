// Factory adds to the status line, but doesn't need it: its page in a real browser where that plugin isn't there.
// Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { copyPlugins } from "../../shared/test/repository.ts";
import { FactoryKind } from "../contract.ts";

it("shows its page as always", { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
	const folder = mkdtempSync(join(tmpdir(), "without-status-"));
	const page = await openPage(
		{ plugins: [copyPlugins(folder, [], ["status"])], as: owner, viewport: DESKTOP },
		context,
	);
	try {
		const { browser, server } = page;
		const at = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const workspace = await things.pi({}, ctx);
			const by = { kind: "person", person: page.as.person } as const;
			const { thing } = await makeThing(things, FactoryKind, { workspace, name: "Factory", input: {}, by }, ctx);
			return `/w/${workspace}/t/${thing}`;
		}, context);
		await page.open(at);
		await browser.settled("[data-factory-view]");
		assert.equal(await browser.evaluate(`document.querySelector("[data-status-line]") === null`), true);
		// Pi says once in the browser's console that nobody is there to take the figures.
		assert.ok(
			browser.errors.length <= 1 && browser.errors.every((said) => said.includes("kind: host")),
			browser.errors.join("\n"),
		);
	} finally {
		await page.close(context);
		rmSync(folder, { recursive: true, force: true });
	}
});
