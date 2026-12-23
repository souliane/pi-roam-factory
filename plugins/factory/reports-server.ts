// The report kinds on the server: what a session's agent hands in is kept with that session's work, until its run
// ended.

import {
	type Ctx,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	type Reference,
	type Self,
	type SessionId,
	sessionOf,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { byOutsider, isVisibleIn, shownIn, weakenedIn } from "./brief.ts";
import type { Kept } from "./engine-run.ts";
import { messages } from "./messages.ts";
import { FactoryStore } from "./own.server.ts";
import { CheckKind, CodeKind, ReviewKind, type ReviewReport, ShipKind } from "./reports.ts";
import { StrangerReviewKind } from "./stranger-review.ts";
import { incomplete, missingIn, ranOutsiders } from "./verdict.ts";

/** Serves the kinds a session's agent reports through on `host`. */
export function serveReports(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, ReviewKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: (report, ctx) => reviewIn(store, sessionOf(workspace), report, ctx),
			};
		},
	});
	thingServer(host, StrangerReviewKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				look: (look, ctx) => store.look({ session: sessionOf(workspace), look }, ctx),
				handIn: (report, ctx) => reviewIn(store, sessionOf(workspace), report, ctx),
			};
		},
	});
	thingServer(host, CheckKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: (found, ctx) => {
					if (found.verdict === "differently" && !found.instead)
						throw incomplete("`instead` has to name the other way.");
					return handedIn<"check">(store, sessionOf(workspace), found, ctx);
				},
			};
		},
	});
	thingServer(host, CodeKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: (pull, ctx) => handedIn<"code">(store, sessionOf(workspace), pull, ctx),
				nothingToDo: ({ reason }, ctx) =>
					handedIn<"code">(store, sessionOf(workspace), { nothing_to_do: reason }, ctx),
			};
		},
	});
	thingServer(host, ShipKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: (report, ctx) => handedIn<"ship">(store, sessionOf(workspace), report, ctx),
			};
		},
	});
}

/** Takes a review's verdict once nothing in it is missing. */
async function reviewIn(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	report: ReviewReport,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	const facts = await store.factsOf({ session }, ctx);
	if (facts === null) return taken(false);
	// From what the engine said when the session was made, never from the report.
	const outsider = byOutsider({ facts });
	if (outsider && (report.proof ?? []).length > 0) throw ranOutsiders();
	const missing = missingIn(report, {
		nothingWasRun: outsider,
		isVisible: isVisibleIn({ facts }),
		weakened: weakenedIn({ facts }),
		shown: outsider ? shownIn({ facts }) : null,
	});
	if (missing !== undefined) throw incomplete(missing);
	// Nothing of a stranger's change is run, so nobody saw it: what such a report names could be anything.
	const wrong = outsider ? null : await store.keepPictures({ session, looks: report.seen ?? [] }, ctx);
	if (wrong !== null) throw incomplete(wrong);
	const findings = report.findings.map((each) => ({ file: null, line: null, ...each }));
	return handedIn<"review">(store, session, { ...report, findings }, ctx);
}

/** The names of `session`'s row, live. */
function namesIn(self: Self<PiRoamPrincipal>, store: Reference<typeof FactoryStore>, session: SessionId) {
	const row = self.liveQuery(store.namesOf.session, { session }, { first: 1 });
	return self.derive([row], ([{ rows }]) => textsIn(rows[0] ?? "{}"));
}

function textsIn(json: string): Record<string, string> {
	const kept: Record<string, unknown> = JSON.parse(json);
	return Object.fromEntries(
		Object.entries(kept).flatMap(([name, text]) => (typeof text === "string" ? [[name, text]] : [])),
	);
}

/** Keeps `report` for the engine, in the shape it reads for that task. */
async function handedIn<T extends keyof Kept>(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	report: Kept[T],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	return taken(await store.report({ session, report: JSON.stringify(report) }, ctx));
}

function taken(kept: boolean): null {
	if (kept) return null;
	throw invalid("args", "souliane.factory: this session's work is over: nothing more is taken from it", {
		message: messages.message("reviewOver"),
	});
}
