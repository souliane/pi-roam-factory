// Version 0.0.2 asked on cards which settings to take over from a repository. That part is gone, and nobody can answer such
// a card any more: those still open are taken back, once. It can go when nobody comes from 0.0.2 any more.

import {
	arr,
	type FacetHost,
	json,
	PersonId,
	type PiRoamPrincipal,
	query,
	type RequestId,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { all } from "../shared/all.ts";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { withdraw } from "./question-run.ts";
import { NO_REQUEST } from "./ticks.ts";

/** The store that asked, by the name it had: so its table is found. */
const OldStore = factoryPlugin.local("code-store", { version: 1, params: {}, members: {} });

export const OldCards = factoryPlugin.table("code-asked", {
	version: 1,
	columns: {
		question: str(),
		factory: FactoryId,
		about: str(),
		changes: json(arr(str()), { version: 1 }),
		person: PersonId,
		workspace: WorkspaceId,
		repository: str(),
		url: str(),
		request: str<RequestId>(),
	},
	key: ["question"],
	indexes: { by_factory: ["factory", "question"] },
});

export function takeOldCardsBack(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(OldStore, (_params, self) => {
		const cards = self.table(OldCards);
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (ctx) => {
			for (const { question, person, request } of await self.tx((tx) => all(tx.rows(cards, query(OldCards))), ctx)) {
				if (request !== NO_REQUEST) await withdraw(runtime.value.host, person, request, ctx);
				await self.tx(async (tx) => tx.delete(cards, { question }), ctx);
			}
		});
		return {};
	});
}
