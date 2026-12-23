// The result thing on the server: what the session's agent hands in is kept with its run, until the run is over.

import { type FacetHost, invalid, type PiRoamPrincipal, sessionOf } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { messages } from "./messages.ts";
import { LoopStore } from "./own.server.ts";
import { mustSaySomething, ResultKind } from "./result.ts";

/** Serves the kind a loop's session hands its result in through. */
export function serveResults(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, ResultKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(LoopStore, {});
			return {
				lookAtGitHub: (asked, ctx) => store.lookAtGitHub({ session: sessionOf(workspace), asked }, ctx),
				handIn: async (handed, ctx) => {
					mustSaySomething(handed);
					const { title, text, nothing_new: nothingNew = false } = handed;
					const result = { title, text, nothingNew };
					if (await store.handIn({ session: sessionOf(workspace), result }, ctx)) return null;
					throw invalid("args", "souliane.loops: this session's work is over: nothing more is taken from it", {
						message: messages.message("runOver"),
					});
				},
			};
		},
	});
}
