// The persisted jobs of the loops of one's own; what they keep is stored data, as in `jobs.ts`.

import { arr, obj, oneOf, str } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import type { OwnLoopId } from "./own-loops.ts";
import { factoryPlugin } from "./plugin.ts";

const EndedAs = oneOf("finished", "failed", "stopped");

/** One run: its session, then its document. */
export const OwnRun = factoryPlugin.job("own-run", {
	version: 1,
	args: obj({ run: str() }),
	result: obj({ ended: EndedAs, problem: str() }),
	persist: { resume: "rerun" },
});

/** Tells the person about one run. */
export const OwnNews = factoryPlugin.job("own-news", {
	version: 1,
	args: obj({ run: str(), name: str(), text: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** Cleans up after one factory's older runs; `failed`: the loops of which something is left, with why. */
export const OwnTidy = factoryPlugin.job("own-tidy", {
	version: 1,
	args: obj({ factory: FactoryId }),
	result: obj({ failed: arr(obj({ loop: str<OwnLoopId>(), text: str() })) }),
	persist: { resume: "rerun" },
});
