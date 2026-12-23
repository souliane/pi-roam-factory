// The store's one job, persisted. What it keeps is stored data, and a job under way never changes its version.

import { bool, obj } from "@earendil-works/pi-roam/v1";
import { RequestKey } from "./own.ts";
import { inboxPlugin } from "./plugin.ts";

/** Follows one question's card; its result, whether an agent closed it: with the chat's answer, or taking it back. */
export const Follow = inboxPlugin.job("follow", {
	version: 1,
	args: obj({ request: RequestKey }),
	result: obj({ chat: bool() }),
	persist: { resume: "rerun" },
});
