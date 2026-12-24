// The ways into a session that has left the lists, once its agent is done: each brings it back first.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import {
	ArchivedPlace,
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	deny,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import type { StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { pull } from "../engine/flow.generated.ts";
import { type Shown, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, item, REVIEW, SESSION } from "./sample.ts";

const NOTHING_FOUND: string[] = [];
let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** Those of `sessions` as Pi's archive knows them: in the place they left. */
function archived(...sessions: SessionId[]): StandIn {
	const place = ids.workspace("pi") as WorkspaceId;
	return {
		serve: (host) =>
			host.serve(ArchivedPlace, () => ({ parent: constant(place), name: constant("A session") }), {
				admit: ({ workspace }) =>
					constant(sessions.some((each) => each === workspace) ? allow({}) : deny("It isn't archived.")),
			}),
	};
}

/** What the page asked Pi to restore. */
const restored = () => on!.page.log.calls.filter(({ method }) => method === "archiveWorkspace").map(({ args }) => args);

const at = () => `${globalThis.location.pathname}${globalThis.location.search}`;

const button = (name: string) => on!.page.screen.findByRole("button", { name });

it("brings back the session that built a change before it shows what changed", async () => {
	const board = [item(12, "proposed", { building: SESSION })];
	on = await shown(state({ board }), { serve: [archived(SESSION)] });
	const change = await button("See the change: acme/shop #12");
	assert.ok(on.page.screen.queryByRole("link", { name: "See the change: acme/shop #12" }) === null);
	assert.deepEqual(restored(), [], "not before somebody asks for it");
	await on.page.user.click(change);
	await waitFor(() => assert.match(at(), new RegExp(`${SESSION}.*~side/pi\\.vcs\\.changes`)));
	assert.deepEqual(restored(), [{ workspace: SESSION, archived: false }]);
});

it("does so from a line's menu too, and leaves a session that is in the lists a plain link", async () => {
	const board = [item(12, "proposed", { building: SESSION, review: REVIEW })];
	on = await shown(state({ board }), { serve: [archived(REVIEW)], sessions: [SESSION] });
	const change = await on.page.screen.findByRole("link", { name: "See the change: acme/shop #12" });
	assert.match(change.getAttribute("href")!, new RegExp(SESSION));
	await on.page.user.click(await button("More about acme/shop #12"));
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Review: acme/shop #12" }));
	await waitFor(() => assert.match(at(), new RegExp(REVIEW)));
	assert.deepEqual(restored(), [{ workspace: REVIEW, archived: false }]);
});

it("offers no restoring to who may only look", async () => {
	const board = [item(12, "proposed", { building: SESSION })];
	on = await shown(state({ board }), { serve: [archived(SESSION)], ticks: VIEWER });
	await on.page.screen.findByRole("link", { name: "See the change: acme/shop #12" });
});

it("brings it back from a line's history", async () => {
	const step = pull.find(({ to, from }) => to === "findings" && from.includes("reviewing"))!;
	const taken = [
		{
			at: ago(5),
			order: 0,
			note: "",
			words: "",
			found: NOTHING_FOUND,
			from: "reviewing",
			to: "findings",
			when: step.when,
			only: step.only,
		},
	] as const;
	on = await shown(state({ board: [item(12, "findings")] }), {
		serve: [archived(REVIEW)],
		taken: taken.map((each) => ({ ...each, by: "agent", session: REVIEW })),
	});
	await on.page.user.click(await button("More about acme/shop #12"));
	await on.page.user.click(await on.page.screen.findByRole("menuitem", { name: "Its steps: acme/shop #12" }));
	await on.page.user.click(await button("Its session"));
	await waitFor(() => assert.match(at(), new RegExp(REVIEW)));
	assert.deepEqual(restored(), [{ workspace: REVIEW, archived: false }]);
});
