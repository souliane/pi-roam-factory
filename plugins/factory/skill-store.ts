// The store of a factory's sets of skills (`SkillStore`). A set stays at the commit a person took until they take the
// newest.

import { type Context, type FacetHost, type PiRoamPrincipal, query, type StoreSelf } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import type { FactoryId } from "./contract.ts";
import { askEngine, EngineInUse, type Reach } from "./engine-call.ts";
import { FactoryStore } from "./own.server.ts";
import { refused } from "./refused.ts";
import { SkillStore } from "./skill-store.server.ts";
import type { SkillSet } from "./skill-sync.ts";
import { type SkillSetLine, SkillSets } from "./skill-tables.ts";
import { ofFactory } from "./whose.ts";

type Parts = ReturnType<typeof openParts>;

function openParts(self: StoreSelf<PiRoamPrincipal>) {
	const runtime = self.registry(ServerRuntime);
	const machines = self.registry(MachineConnections);
	const engine = self.registry(EngineInUse);
	const reach: Reach = { host: () => runtime.value.host, keep: () => machines.value, engine: () => engine.value };
	return {
		self,
		reach,
		sets: self.table(SkillSets),
		factories: self.get(FactoryStore, {}),
	};
}

/** Serves `SkillStore` on `facet`. */
export function serveSkillStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(SkillStore, (_params, self) => {
		const parts = openParts(self);
		const { sets } = parts;
		const rowAt = (factory: FactoryId, repository: string, ctx: Context) =>
			self.tx((tx) => tx.get(sets, { factory, name: repository.toLowerCase() }), ctx);
		return {
			sets: self.queries(sets, { map: shown }, { of: ({ factory }) => query(SkillSets).where(ofFactory(factory)) }),
			add: async ({ factory, repository }, ctx) => {
				if ((await rowAt(factory, repository, ctx)) !== undefined) throw refused("twice");
				const commit = await fetchedNewest(parts, factory, repository, ctx);
				const row = { factory, name: repository.toLowerCase(), repository, commit };
				return self.tx(async (tx) => {
					tx.put(sets, row);
					return null;
				}, ctx);
			},
			takeNewest: async ({ factory, repository }, ctx) => {
				const row = await rowAt(factory, repository, ctx);
				if (row === undefined) throw refused("notListed", repository);
				const commit = await fetchedNewest(parts, factory, row.repository, ctx);
				const at = { factory, name: row.name };
				return self.tx(async (tx) => {
					// Somebody may have removed it meanwhile.
					if ((await tx.get(sets, at)) !== undefined) tx.update(sets, at, { commit });
					return null;
				}, ctx);
			},
			remove: ({ factory, repository }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(sets, { factory, name: repository.toLowerCase() });
					return null;
				}, ctx),
			forget: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(sets, ofFactory(factory));
					return null;
				}, ctx),
		};
	});
}

/** The newest commit of the set, once it is fetched: refused where it can't be had, and nothing changes then. */
async function fetchedNewest(
	{ factories, reach }: Parts,
	factory: FactoryId,
	repository: string,
	ctx: Context,
): Promise<string> {
	const whose = await factories.whose({ factory }, ctx);
	if (whose === null) throw refused("factoryGone");
	const location = (await factories.kept.one.page({ factory }, 1, ctx)).items[0]?.settings.location ?? null;
	const said = await askEngine(
		reach,
		{ ...whose, location },
		async (engine, run) => {
			const commit = await engine.newestSkillSet(run, repository);
			await engine.fetchSkillSet(run, location?.folder ?? "", repository, commit);
			return commit;
		},
		ctx,
	);
	if (said.kind === "failed") throw refused("setNotTaken", said.text);
	return said.answer;
}

function shown({ repository, commit }: SkillSetLine): SkillSet {
	return { repository, commit: commit === "" ? null : commit };
}
