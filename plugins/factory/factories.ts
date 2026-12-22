// The factories a person sees anywhere in this Pi, and the app that opens on them.

import { FactoryKind } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

/** The app: a factory first, the rest of Pi one press away. */
export const FactoryApp = factoryPlugin.app("app");

/** Every factory the reader is let in on, by name. */
export const Factories = factoryPlugin.selection("factories", {
	kinds: [FactoryKind],
	depth: "everything",
	sort: [{ by: "name", dir: "asc" }],
});
