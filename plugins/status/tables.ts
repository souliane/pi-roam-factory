// The plugin's table. From its version 1 on it changes by a new version with a migration only.

import { str } from "@earendil-works/pi-roam/v1";
import { StatusId } from "./contract.ts";
import { statusPlugin } from "./plugin.ts";

/** What people set. */
export const Settings = statusPlugin.table("settings", {
	version: 1,
	columns: {
		line: StatusId,
		/** `""`: nowhere. */
		allowanceFrom: str(),
	},
	key: ["line"],
});
