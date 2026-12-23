// Serves the history of a piece of work to whoever may see its factory.

import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { FactoryStore } from "./own.server.ts";
import { readersOf } from "./readers.ts";
import { StepHistory } from "./step-history.ts";

/** More steps than one piece of work takes: at most three rounds of a few tries each. */
const STEPS_MAX = 1000;

export function serveStepHistory(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		StepHistory,
		({ thing, repository, key }, _principal, _admitted, self) => {
			const store = self.get(FactoryStore, {});
			const work = { factory: thing, name: repository.toLowerCase(), key };
			const taken = self.liveQuery(store.history.of, work, { first: STEPS_MAX });
			const given = self.liveQuery(store.given.of, work, { first: STEPS_MAX });
			return {
				steps: self.derive([taken], ([{ rows }]) => rows),
				given: self.derive([given], ([{ rows }]) => rows),
			};
		},
		{ admit: (params, principal, self) => readersOf(self, params, principal) },
	);
}
