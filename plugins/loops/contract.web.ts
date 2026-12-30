// What another plugin's pages may draw of loops, and what they may know and do.

import { idOf, mayMake, ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin, useHeld, useHeldEach, useMakeIn, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import type { LoopsHere } from "./contract.ts";
import { type LoopId, LoopsKind } from "./contract.ts";

// When a loop runs, in words.
export { WhenWords } from "./when-words.tsx";

const loopsWeb = plugin("souliane.loops");

/** The loops of a place with all a person may do to them; the first one added there makes the place's list. */
export const LoopsAt = loopsWeb.component<{ readonly workspace: WorkspaceId }>("loops-at");

const LIST = ["list"] as const;

/** The lists of loops right in `workspace`; `undefined` while they load or can't be read. */
export function useListsAt(workspace: WorkspaceId) {
	const params = useMemo(() => ({ workspace, kind: LoopsKind.name, from: "here" as const }), [workspace]);
	const held = useHeld(ThingsList, params, LIST);
	return held.kind === "ready" ? held.held.data.list.rows : undefined;
}

const LOOPS = ["loops"] as const;
const MAKES = ["makes"] as const;

/** The place's lists as the reader holds them; `undefined` while they load. */
function useHeldLists(workspace: WorkspaceId) {
	const lists = useListsAt(workspace);
	const params = useMemo(
		() => (lists ?? []).flatMap((row) => idOf(LoopsKind, row) ?? []).map((thing) => ({ workspace, thing })),
		[lists, workspace],
	);
	const holds = useHeldEach(LoopsKind.contract, params, LOOPS);
	if (lists === undefined || holds.some(({ kind }) => kind === "loading")) return undefined;
	return holds.flatMap((hold) => (hold.kind === "ready" ? [hold.held] : []));
}

/** The loops right in `workspace`; `undefined` while they load. */
export function useLoopsAt(workspace: WorkspaceId): LoopsHere | undefined {
	const held = useHeldLists(workspace);
	const place = useWorkspace(workspace, MAKES);
	const makeIn = useMakeIn();
	const mayMakeList = place.kind === "ready" && mayMake(place.held.data.makes, LoopsKind);
	if (held === undefined) return undefined;
	const loops = held.flatMap(({ data }) => data.loops);
	const first = held[0]?.can.configure;
	if (held.length === 0 ? !mayMakeList : first === undefined) return { loops };
	const of = (loop: LoopId) => {
		const may = held.find(({ data }) => data.loops.some((each) => each.loop === loop))?.can.configure;
		if (may === undefined) throw new Error("This loop is gone, or you may not change it.");
		return may;
	};
	return {
		loops,
		hands: {
			add: (loop, ctx) =>
				first === undefined
					? makeIn(workspace, LoopsKind, { name: "Loops", input: { loops: [loop] } }, ctx)
					: first.addLoop(loop, ctx),
			change: (loop, change, ctx) => of(loop).changeLoop({ loop, change }, ctx),
			switch: (loop, on, ctx) => of(loop).switchLoop({ loop, on }, ctx),
			remove: (loop, ctx) => of(loop).removeLoop({ loop }, ctx),
		},
	};
}

/** Whether a loop right in `workspace` is one that `counts`. */
export function useHasLoops(workspace: WorkspaceId, counts: (loop: LoopId) => boolean): boolean {
	return useHeldLists(workspace)?.some(({ data }) => data.loops.some(({ loop }) => counts(loop))) ?? false;
}
