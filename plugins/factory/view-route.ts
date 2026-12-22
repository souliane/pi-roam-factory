// The view of a factory and its piece of the address: the Board (none), the Loops (`loops`) or a page of it.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";
import { factoryPlugin } from "./plugin.ts";

/** The one view of a factory. */
export const FactoryView = factoryPlugin.view("factory");

/** The parts of the view a tab opens, in their order. */
export const TABS = ["board", "loops"] as const;

/** Pages of the view that are looked at now and then, reached by a link. */
const PAGES = ["how", "score"] as const;

/** A part of the view. */
export type Part = (typeof TABS)[number] | (typeof PAGES)[number];

/** Every part but the Board, which has no segment, by its one segment. */
const NAMED: readonly Part[] = [...TABS, ...PAGES].filter((part) => part !== "board");

export const partRoute: RouteShape<Part> = {
	parse: (segments) => {
		if (segments.length === 0) return { value: "board", inner: [] };
		const part = NAMED.find((each) => each === segments[0]);
		return part === undefined || segments.length > 1 ? undefined : { value: part, inner: [] };
	},
	format: (part) => (part === "board" ? [] : [part]),
};
