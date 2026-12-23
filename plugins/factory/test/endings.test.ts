// When a session may go: never while anything it worked on is open, never before the engine knows how it ended.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf, NO_TIME } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { isDue, overIn } from "../endings.ts";
import type { State } from "../engine/shapes.ts";
import type { ItemLine } from "../item-tables.ts";
import type { SessionLine } from "../tables.ts";
import { issue, SHOP } from "./kit.ts";
import { itemLine, sessionLine } from "./rows.ts";

const BRANCH = "factory/7-add-a-gift-card";
const at = (number: number, state: State, branch: string | null = BRANCH): ItemLine =>
	itemLine(issue({ key: `${SHOP}#${number}`, number, state, branch }));
const built = sessionLine({
	run: "built",
	key: `${SHOP}#7`,
	branch: BRANCH,
	status: "told",
	session: ids.session("s1"),
});
const reviewed = sessionLine({
	run: "reviewed",
	task: "review",
	key: `${SHOP}#12`,
	branch: null,
	status: "told",
	session: ids.session("s2"),
});
const over = (sessions: readonly SessionLine[], items: readonly ItemLine[]) =>
	overIn(sessions, items).map((row) => row.run);

describe("a session's work", () => {
	it("is done once the issue and its pull request both are", () => {
		const both = [built, reviewed];
		assert.deepEqual(over(both, [at(7, "proposed"), at(12, "merged")]), ["reviewed"]);
		assert.deepEqual(over(both, [at(7, "closed"), at(12, "ready")]), []);
		assert.deepEqual(over(both, [at(7, "closed"), at(12, "merged")]), ["built", "reviewed"]);
		assert.deepEqual(over(both, []), ["built", "reviewed"], "nothing listed any more");
		for (const state of ["stuck", "asked", "found", "findings"] as const)
			assert.deepEqual(over([built], [at(7, state)]), [], state);
	});

	it("isn't while the session works, waits, or its end isn't told; nor while it works on something else", () => {
		for (const status of ["waiting", "working", "halting", "ended"] as const)
			assert.deepEqual(over([{ ...built, status }], []), [], status);
		const repair = { ...built, run: "repair", key: `${SHOP}#30`, branch: "other", status: "working" } as const;
		assert.deepEqual(over([built, repair], [at(7, "closed"), at(30, "fixing", "other")]), []);
	});

	it("is kept for the days people chose; a factory that is gone keeps none", () => {
		const now = epochOf(10 * 86_400_000);
		const since = (days: number) => ({ ...built, over: epochOf(now - days * 86_400_000) });
		assert.deepEqual(
			[since(2), since(3)].map((row) => isDue(row, 3, now)),
			[false, true],
		);
		assert.ok(isDue(since(0), 0, now));
		assert.ok(isDue(since(0), undefined, now));
		assert.equal(isDue({ ...built, over: NO_TIME }, 0, now), false);
	});
});
