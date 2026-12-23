// The loops made beside a factory, for the server: read and changed in a person's name, whose rights decide, as
// `useLoopsAt` does it for a page.

import {
	type Ctx,
	idOf,
	type PiRoamPrincipal,
	type Reference,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { LoopHands, LoopsHere } from "../loops/contract.ts";
import { type LoopId, type LoopsId, LoopsKind } from "../loops/contract.ts";

type Own = Ctx<PiRoamPrincipal>;
type List = Reference<typeof LoopsKind.contract>;

/** The loops right in `workspace`, as the person of `ctx` holds them. */
export async function loopsHere(workspace: WorkspaceId, ctx: Own): Promise<LoopsHere> {
	const things = await ctx.get(ThingsList, { workspace, kind: LoopsKind.name, from: "here" });
	const { rows } = await until(things.list, () => true, ctx);
	const lists: { readonly list: List; readonly ids: readonly LoopId[] }[] = [];
	const loops: LoopsHere["loops"][number][] = [];
	for (const thing of rows.flatMap((row) => idOf(LoopsKind, row) ?? [])) {
		const list = await ctx.get(LoopsKind.contract, { workspace, thing });
		if (list.loops === undefined) continue;
		const found = await until(list.loops, () => true, ctx);
		loops.push(...found);
		lists.push({ list, ids: found.map(({ loop }) => loop) });
	}
	const first = lists[0]?.list;
	const add = first === undefined ? await makingList(workspace, ctx) : first.addLoop;
	return add === undefined ? { loops } : { loops, hands: handsOver(lists, (loop, own) => add(loop, own)) };
}

function handsOver(
	lists: readonly { readonly list: List; readonly ids: readonly LoopId[] }[],
	add: LoopHands["add"],
): LoopHands {
	const of = (loop: LoopId) => {
		const { list } = lists.find(({ ids }) => ids.includes(loop)) ?? {};
		const { changeLoop, switchLoop, removeLoop } = list ?? {};
		if (changeLoop === undefined || switchLoop === undefined || removeLoop === undefined)
			throw new Error("This loop is gone, or you may not change it.");
		return { changeLoop, switchLoop, removeLoop };
	};
	return {
		add,
		change: (loop, change, ctx) => of(loop).changeLoop({ loop, change }, ctx),
		switch: (loop, on, ctx) => of(loop).switchLoop({ loop, on }, ctx),
		remove: (loop, ctx) => of(loop).removeLoop({ loop }, ctx),
	};
}

/** Makes the place's list with its first loop; `undefined`: the person may not. */
async function makingList(workspace: WorkspaceId, ctx: Own): Promise<LoopHands["add"] | undefined> {
	const place = await ctx.get(Workspace, { workspace });
	const { makeThing } = place;
	if (makeThing === undefined) return undefined;
	let made: Promise<List> | undefined;
	return async (loop, own) => {
		if (made !== undefined) return (await made).addLoop?.(loop, own);
		const making = makeThing({ kind: LoopsKind.name, name: "Loops", input: { loops: [loop] } }, own).then(
			({ thing }) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: a thing of this kind was just made
				const list = thing as LoopsId;
				return ctx.get(LoopsKind.contract, { workspace, thing: list });
			},
		);
		// Not kept before it is there: the next loop tries again.
		await making;
		made = making;
		return made;
	};
}
