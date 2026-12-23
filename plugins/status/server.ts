// The plugin on the server: the status line as each reader holds it, over what is read for all of them.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { StatusKind } from "./contract.ts";
import { Readings, serveReadings } from "./readings.ts";

export default defineFacet((host) => {
	serveReadings(host);
	thingServer(host, StatusKind, {
		implement: ({ thing: line, self }) => {
			const readings = self.get(Readings, { line });
			return {
				room: () => self.derive([readings.room], ([now]) => now),
				allowance: () => self.derive([readings.allowance], ([now]) => now),
			};
		},
	});
});
