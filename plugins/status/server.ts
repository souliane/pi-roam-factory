// The plugin on the server: the status line as each reader holds it, over what is read for all of them.

import { defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { StatusKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { namesAPlace } from "./place-name.ts";
import { Readings, StatusStore, serveReadings } from "./readings.ts";

export default defineFacet((host) => {
	serveReadings(host);
	thingServer(host, StatusKind, {
		implement: ({ thing: line, self }) => {
			const readings = self.get(Readings, { line });
			const store = self.get(StatusStore, {});
			const settings = self.liveQuery(store.allowanceFrom.of, { line }, { first: 1 });
			return {
				room: () => self.derive([readings.room], ([now]) => now),
				allowance: () => self.derive([readings.allowance], ([now]) => now),
				allowanceFrom: () => self.derive([settings], ([{ rows }]) => rows[0] ?? ""),
				readAllowanceFrom: ({ from }, ctx) => {
					if (!namesAPlace(from))
						throw invalid("args", "souliane.status: this names no address and no file", {
							message: messages.message("allowanceFromInvalid"),
						});
					return store.readAllowanceFrom({ line, from }, ctx);
				},
			};
		},
	});
});
