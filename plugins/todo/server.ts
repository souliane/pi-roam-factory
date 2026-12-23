// The list on the server: one stored value per list, and what a list is for one caller.

import { arr, defineFacet, epochNow, int, obj } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Item, TodoKind } from "./contract.ts";
import { added, changed, type Kept, moved, removed } from "./items.ts";
import { todoPlugin } from "./plugin.ts";

/** A list's items, and the number the next one gets. */
export const Items = todoPlugin.thingValue(TodoKind, "items", {
	version: 1,
	schema: obj({ next: int(), items: arr(Item) }),
	empty: { next: 1, items: [] },
});

export default defineFacet((host) => {
	thingServer(host, TodoKind, {
		values: [Items],
		implement: ({ thing, caller, self }) => {
			const kept = Items.at(self, thing);
			// A person ticks something off because they know; an agent has to say what shows it.
			const mustShow = caller.kind !== "person";
			return {
				items: () => self.derive([kept.value], ([{ items }]) => items),
				add: async ({ items, from = null }, ctx) => {
					let first = 0;
					await kept.update((now) => {
						first = now.next;
						return own(added(now, items, { from, now: epochNow(), mustShow }));
					}, ctx);
					return items.map((_, at) => first + at);
				},
				change: ({ changes }, ctx) =>
					kept.update((now) => own(changed(now, changes, { now: epochNow(), mustShow })), ctx),
				move: ({ item, before }, ctx) => kept.update((now) => own(moved(now, item, before)), ctx),
				remove: ({ item }, ctx) => kept.update((now) => own(removed(now, item)), ctx),
			};
		},
	});
});

/** A list as the store takes it: plain values, none of them a part of the draft it was made from. */
function own({ next, items }: Kept) {
	return {
		next,
		items: items.map(({ links, from, ...item }) => ({
			...item,
			links: links.map((link) => ({ ...link })),
			from: from === null ? null : { ...from },
		})),
	};
}
