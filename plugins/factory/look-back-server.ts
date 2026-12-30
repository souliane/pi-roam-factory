// The loop "Look back": each factory is given it once, and each of its runs the list of what went wrong since the last.

import { type Ctx, epochNow, eq, type PiRoamPrincipal, query, reportError } from "@earendil-works/pi-roam/v1";
import { type LoopFeed, LoopsAnywhere } from "../loops/contract.server.ts";
import { WEEKDAYS, type WhenInput } from "../loops/contract.ts";
import { all } from "../shared/all.ts";
import type { FactoryId } from "./contract.ts";
import { LOOK_BACK } from "./instructions.generated.ts";
import { Items } from "./item-tables.ts";
import { lookBackList } from "./look-back.ts";
import { isLookBack, LOOK_BACK_ID, lookBackOf } from "./look-back-id.ts";
import type { Parts } from "./store-parts.ts";
import * as tables from "./tables.ts";
import { ofFactory } from "./whose.ts";

export function lookBackFeed({ rows, tx }: Parts): LoopFeed {
	return {
		read: ({ loop, since }, ctx) =>
			tx(async (own) => {
				if (!isLookBack(loop)) return;
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what `lookBackOf` put there.
				const factory = loop.slice(LOOK_BACK_ID.length) as FactoryId;
				if ((await own.get(rows.factories, { factory })) === undefined) return null;
				const kept = {
					repositories: await rows.repositoriesOf(own, factory),
					items: await all(own.rows(rows.items, query(Items).where(ofFactory(factory)))),
					steps: await all(own.rows(rows.takenSteps, query(tables.TakenSteps).where(ofFactory(factory)))),
				};
				return lookBackList(kept, since, epochNow());
			}, ctx),
	};
}

/**
 * Gives each factory with a loop on its "Look back", every day in the night, once a model is there: who deletes it doesn't
 * get it again.
 */
export async function giveLookBack({ rows, tx }: Parts, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const without = await tx(async (own) => {
		const on = new Set((await rows.everyLoop(own)).filter((loop) => loop.on).map(({ factory }) => factory));
		return (await rows.everyFactory(own)).filter((each) => !each.gaveLookBack && on.has(each.factory));
	}, ctx);
	for (const { factory, workspace, person, location } of without) {
		if (location === null) continue;
		const when: WhenInput = { kind: "days", days: [...WEEKDAYS], at: "05:30" };
		const make = { name: "Look back", when, instruction: LOOK_BACK, location, on: true };
		try {
			const loops = await ctx.get(LoopsAnywhere, {});
			if (!(await loops.add({ workspace, person, loop: lookBackOf(factory), make }, ctx))) continue;
			await tx(async (own) => {
				own.updateWhere(rows.factories, (row) => eq(row.factory, factory), { gaveLookBack: true });
			}, ctx);
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			reportError("souliane.factory: a factory did not get its loop “Look back”; tried again", error, ctx);
		}
	}
}
