// What each act does to a list: from the list as it is to the list as it shall be, or a refusal. Nothing here is stored.

import { type EpochMs, invalid } from "@earendil-works/pi-roam/v1";
import { type From, ITEMS_MAX, type Item, type ItemChange, type NewItem } from "./contract.ts";
import { messages } from "./messages.ts";

/** A list as it is stored. */
export type Kept = {
	/** The number the next item gets. */
	readonly next: number;
	readonly items: readonly Item[];
};

/** How long what is done stays. */
const DONE_STAYS_MS = 7 * 24 * 60 * 60_000;

const EMPTY = { state: "open", who: "", waitsFor: "", doneWhen: "", proof: "", links: [] } as const;

/** Adds `items` at the end. `mustShow`: whether what is done has to say what shows it. */
export function added(
	{ next, items }: Kept,
	more: readonly NewItem[],
	{ from, now, mustShow }: { readonly from: From | null; readonly now: EpochMs; readonly mustShow: boolean },
): Kept {
	const kept = swept(items, now);
	if (kept.length + more.length > ITEMS_MAX)
		throw invalid("args", "souliane.todo: the list is full", { message: messages.message("full") });
	const made = more.map((each, at): Item => ({ ...EMPTY, links: [], ...each, item: next + at, from, changedAt: now }));
	for (const item of made) checked(item, mustShow);
	return { next: next + more.length, items: [...kept, ...made] };
}

/** Changes items; what only told of a state that is over goes with it. */
export function changed(
	{ next, items }: Kept,
	changes: readonly ItemChange[],
	{ now, mustShow }: { readonly now: EpochMs; readonly mustShow: boolean },
): Kept {
	const after = new Map(items.map((item) => [item.item, item]));
	for (const change of changes) {
		const before = after.get(change.item) ?? missing(change.item);
		const item = { ...merged(before, change), changedAt: now };
		if (change.state !== undefined || change.links !== undefined || change.proof !== undefined)
			checked(item, mustShow);
		after.set(change.item, item);
	}
	return { next, items: swept([...after.values()], now) };
}

/** `before` with what `change` gives; what it waits for and what shows it go with the state they belong to. */
function merged(before: Item, change: ItemChange): Item {
	const item = { ...before, ...change };
	return {
		...item,
		waitsFor: item.state === "waits" || item.state === "asks" ? item.waitsFor : "",
		proof: item.state === "done" ? item.proof : "",
	};
}

/** Puts item `item` before item `before`; `null`: at the end. */
export function moved({ next, items }: Kept, item: number, before: number | null): Kept {
	const one = items.find((each) => each.item === item) ?? missing(item);
	const others = items.filter((each) => each.item !== item);
	if (before === item) return { next, items };
	const at = before === null ? others.length : others.findIndex((each) => each.item === before);
	if (at === -1) return missing(before ?? item);
	return { next, items: [...others.slice(0, at), one, ...others.slice(at)] };
}

export function removed({ next, items }: Kept, item: number): Kept {
	return { next, items: items.filter((each) => each.item !== item) };
}

/** Without what has been done for long enough. */
function swept(items: readonly Item[], now: EpochMs): readonly Item[] {
	return items.filter(({ state, changedAt }) => state !== "done" || now - changedAt < DONE_STAYS_MS);
}

function checked({ item, state, proof, links }: Item, mustShow: boolean): void {
	if (mustShow && state === "done" && proof.trim() === "")
		throw invalid("args", `souliane.todo: item ${item} is done only with a proof: what shows it`, {
			message: messages.message("noProof", item),
		});
	if (links.some(({ url }) => !/^https?:\/\/\S+$/i.test(url)))
		throw invalid("args", "souliane.todo: a link starts with https:// or http://", {
			message: messages.message("noAddress"),
		});
}

function missing(item: number): never {
	throw invalid("args", `souliane.todo: there is no item ${item} on this list`, {
		message: messages.message("noItem", item),
	});
}
