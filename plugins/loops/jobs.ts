// The plugin's persisted jobs. What they keep is stored data: a change needs a new version.

import { arr, obj, oneOf, str } from "@earendil-works/pi-roam/v1";
import { type LoopId, LoopsId } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";

const EndedAs = oneOf("finished", "failed", "stopped");

/** One run: its session, then its document. */
export const Run = loopsPlugin.job("run", {
	version: 1,
	args: obj({ run: str() }),
	result: obj({ ended: EndedAs, problem: str() }),
	persist: { resume: "rerun" },
});

/** Tells the person about one run. */
export const News = loopsPlugin.job("news", {
	version: 1,
	args: obj({ run: str(), name: str(), text: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** Cleans up after one list's older runs; `failed`: the loops of which something is left, with why. */
export const Tidy = loopsPlugin.job("tidy", {
	version: 1,
	args: obj({ list: LoopsId }),
	result: obj({ failed: arr(obj({ loop: str<LoopId>(), text: str() })) }),
	persist: { resume: "rerun" },
});
