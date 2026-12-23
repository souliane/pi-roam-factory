// How the list is shown: in groups, what waits for the reader first, each in the list's own order.

import type { Item } from "./contract.ts";

/** The groups in their order; what is done is folded below them. */
export const GROUPS = [
	{ state: "asks", title: "asks" },
	{ state: "working", title: "working" },
	{ state: "open", title: "next" },
	{ state: "waits", title: "waits" },
] as const;

/** Where item `item` goes one step up or down within `group`: the item it stands before then; `undefined`: nowhere. */
export function stepOf(
	group: readonly Item[],
	item: number,
	by: "up" | "down",
): { readonly before: number | null } | undefined {
	const at = group.findIndex((each) => each.item === item);
	if (by === "up") {
		const above = group[at - 1];
		return above === undefined ? undefined : { before: above.item };
	}
	return group[at + 1] === undefined ? undefined : { before: group[at + 2]?.item ?? null };
}
