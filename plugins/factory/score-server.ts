// Serves the score card of a factory to whoever may see the factory.

import { epochNow, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { FactoryStore } from "./own.server.ts";
import { readersOf } from "./readers.ts";
import { ScoreCard } from "./score.ts";
import { scoreCard } from "./score-card.ts";

/** More pieces of work than a factory finishes while they are kept. */
const LINES_MAX = 5000;

export function serveScoreCard(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		ScoreCard,
		({ thing }, _principal, _admitted, self) => {
			const lines = self.liveQuery(self.get(FactoryStore, {}).scores.of, { factory: thing }, { first: LINES_MAX });
			return { score: self.derive([lines], ([{ rows }]) => scoreCard(rows, epochNow())) };
		},
		{ admit: (params, principal, self) => readersOf(self, params, principal) },
	);
}
