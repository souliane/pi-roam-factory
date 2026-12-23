// Every list of loops there is, for following where each one lives.

import { LoopsKind } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";

export const EveryList = loopsPlugin.selection("every-list", {
	kinds: [LoopsKind],
	depth: "everything",
	sort: [{ by: "name", dir: "asc" }],
});
