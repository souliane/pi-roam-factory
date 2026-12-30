// Before a session is made and told its work, puts the links to the factory's sets of skills where it starts
// (`engine/skill-set.ts`). Nothing here holds work up: what its agent starts without is said on the repository, until the
// loop of its task looks again.

import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { loopOf } from "./engine/shapes.ts";
import { askEngine } from "./engine-call.ts";
import { byOutsider } from "./session-facts.ts";
import { type Asked, folderOfSession } from "./session-run.ts";
import { SkillStore } from "./skill-store.server.ts";
import { sayAlso } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";

/** More than anybody has of sets. */
const ROWS_MAX = 1000;

export async function skillsReady(
	parts: Parts,
	{ factory, row, isPublic }: Pick<Asked, "factory" | "row" | "isPublic">,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	// A stranger's change is only shown, and that session can open no file. In a public repository the folder where all
	// reviews start is put right all the same: it may hold links from when the repository was private.
	if (row.task === "review" && byOutsider(row) && !isPublic) return;
	const store = await ctx.get(SkillStore, {});
	const { items } = await store.sets.of.page({ factory: factory.factory }, ROWS_MAX, ctx);
	const sets = items.map(({ repository, commit }) => ({ repository, commit: commit ?? "" }));
	const linking = { sets, isPublic, root: factory.location?.folder ?? "", folder: folderOfSession(row) };
	const said = await askEngine(parts.reach, factory, (engine, run) => engine.linkSkillSets(run, linking), ctx);
	let without: readonly string[] = [];
	if (said.kind === "answered") without = said.answer;
	else if (sets.length > 0) without = [`Agents start without your sets of skills here: ${said.text}`];
	if (without.length === 0) return;
	const at = { factory: row.factory, name: row.name };
	await parts.tx((tx) => sayAlso(parts, tx, at, loopOf(row.task), without), ctx);
}
