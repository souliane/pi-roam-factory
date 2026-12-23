// "See the change" in a real Chromium: the address the Board links shows what a session's branch changed, on a phone.
// Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type TypedPath, until } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, openPage, owner, PHONE, within } from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { ITS_CHANGE } from "../app-links.ts";

it("shows what the session's branch changed", { skip: BROWSER_SKIP, timeout: 120_000 }, async () => {
	const page = await openPage({ plugins: [REPOSITORY], as: owner, viewport: PHONE }, context);
	try {
		const { browser, server } = page;
		const folder = join(server.home, "shop");
		branchWithAChange(folder);
		const session = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			const machine = (await until(device.thing, (thing) => thing !== "", within("this device", ctx))) as MachineId;
			const input = { location: { kind: "folder", location: { machine, folder: folder as TypedPath } } as const };
			const by = { kind: "person", person: page.as.person } as const;
			return (await makeWorkspace(things, SessionWorkspace, { workspace: pi, name: "Built", input, by }, ctx))
				.workspace;
		}, context);
		if (ITS_CHANGE.kind !== "app") throw new Error("the change is shown by an app");
		await page.open(`/at/w/${session}/-/${ITS_CHANGE.piece?.join("/")}?app=${ITS_CHANGE.app}`);
		// Each waits until it is so, and fails when it never is.
		await assert.doesNotReject(
			browser.wait(`document.querySelector("[data-vcs-branch]")?.textContent.includes("factory/12-basket")`),
		);
		await assert.doesNotReject(browser.wait(`document.body.textContent.includes("the price with tax")`));
	} finally {
		await page.close(context);
	}
});

/** A repository in `folder` on a branch with one commit more than its default branch. */
function branchWithAChange(folder: string): void {
	mkdirSync(folder, { recursive: true });
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", ...args], { cwd: folder });
	git("init", "-q", "-b", "main");
	writeFileSync(join(folder, "basket.txt"), "the price\n");
	git("add", ".");
	git("commit", "-qm", "The basket");
	git("switch", "-qc", "factory/12-basket");
	writeFileSync(join(folder, "basket.txt"), "the price with tax\n");
	git("commit", "-qam", "Show the price with tax");
}
