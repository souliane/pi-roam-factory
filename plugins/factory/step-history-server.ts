// Serves the history of a piece of work to whoever may see its factory.

import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";
import { FactoryStore } from "./own.server.ts";
import { readersOf } from "./readers.ts";
import { StepHistory } from "./step-history.ts";

/** More steps than one piece of work takes: its repairs are limited, and each has a few tries. */
const STEPS_MAX = 1000;

export function serveStepHistory(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		StepHistory,
		({ workspace, thing, repository, key }, principal, _admitted, self) => {
			const store = self.get(FactoryStore, {});
			const work = { factory: thing, name: repository.toLowerCase(), key };
			const taken = self.liveQuery(store.history.of, work, { first: STEPS_MAX });
			const given = self.liveQuery(store.given.of, work, { first: STEPS_MAX });
			return {
				// A finding can be a weakness: it is for those who answer the factory's cards, not for all who may look.
				steps: self.derive([taken, givesTo(self, workspace, callerOfPrincipal(principal))], ([{ rows }, gives]) =>
					Object.hasOwn(gives, thing) && gives[thing]?.ticks.includes("configure") === true
						? rows
						: rows.map((row) => ({ ...row, found: [] })),
				),
				given: self.derive([given], ([{ rows }]) => rows),
			};
		},
		{ admit: (params, principal, self) => readersOf(self, params, principal) },
	);
}
