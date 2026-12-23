// The app's piece of the address: none is a factory with its view's own piece after it, `~all` the list of factories,
// `~settings` the settings of the factory shown.

import type { RouteShape } from "@earendil-works/pi-roam/v1/web";

export type AppPart = "factory" | "all" | "settings";

export const FACTORY_SETTINGS: AppPart = "settings";

export const factoryRoute: RouteShape<AppPart> = {
	parse: (segments) => {
		const [first] = segments;
		if (first === undefined || !first.startsWith("~")) return { value: "factory", inner: segments };
		if (segments.length !== 1) return undefined;
		if (first === "~all") return { value: "all", inner: [] };
		return first === "~settings" ? { value: "settings", inner: [] } : undefined;
	},
	format: (part) => (part === "factory" ? [] : [`~${part}`]),
};
