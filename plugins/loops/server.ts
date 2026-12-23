// The plugin on the server: the store with its jobs, the kinds over it, and the news it tells.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { LoopNews } from "./contract.ts";
import { EveryList } from "./lists.ts";
import { serveLoops } from "./loops-server.ts";
import { serveResults } from "./result-server.ts";
import { serveLoopStore } from "./store.ts";

export default defineFacet((host, self) => {
	serveRequestTypes(self, [LoopNews]);
	serveSelections(host, [EveryList]);
	serveLoopStore(host);
	serveLoops(host);
	serveResults(host);
});
