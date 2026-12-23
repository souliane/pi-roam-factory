// The store of a factory's sets of skills (`SkillStore`). A set counts at the commit a person took: a look at it finds what
// is newer and changes nothing.

import {
	type Context,
	eq,
	type FacetHost,
	type Implementation,
	type PiRoamPrincipal,
	query,
	type StoreSelf,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { all } from "./code-parts.ts";
import type { FactoryId } from "./contract.ts";
import type { RunProgram } from "./engine/run.ts";
import { askEngine, type Engine, EngineInUse, type Reach } from "./engine-call.ts";
import { FactoryStore } from "./own.server.ts";
import { refusal, setNotTaken } from "./rows.ts";
import { inOrder } from "./skill-order.ts";
import { SkillStore } from "./skill-store.server.ts";
import type { SkillSet } from "./skill-sync.ts";
import { SkillFits, SkillLook, type SkillSetLine, SkillSets, type StoredSkill } from "./skill-tables.ts";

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
		fits: self.table(SkillFits),
		factories: self.get(FactoryStore, {}),
	};
}

/** Serves `SkillStore` on `facet`. */
export function serveSkillStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(SkillStore, (_params, self) => {
		const parts = openParts(self);
		const { sets, fits } = parts;
		return {
			sets: self.queries(
				sets,
				{ map: shown },
				{
					// by_place
					of: ({ factory }) =>
						query(SkillSets)
							.where((row) => eq(row.factory, factory))
							.orderBy((row) => row.place, "asc"),
				},
			),
			fits: self.queries(
				fits,
				{ map: ({ skill, files }) => ({ skill, files }) },
				{ of: ({ factory }) => query(SkillFits).where((row) => eq(row.factory, factory)) },
			),
			...choosing(parts),
			changeFits: ({ factory, skill, fits: files }, ctx) =>
				self.tx(async (tx) => {
					if (files === null) tx.delete(fits, { factory, skill });
					else tx.put(fits, { factory, skill, files });
					return null;
				}, ctx),
			forget: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(sets, (row) => eq(row.factory, factory));
					tx.deleteWhere(fits, (row) => eq(row.factory, factory));
					return null;
				}, ctx),
		};
	});
}

type Members = Implementation<typeof SkillStore>;

/** Which sets there are, and at which commit. */
function choosing(parts: Parts): Pick<Members, "add" | "remove" | "order" | "look" | "takeNewer"> {
	const { self, sets } = parts;
	const job = lookJob(parts);
	const start = (tx: Tx, factory: FactoryId, name: string) => {
		const look = uuidv7();
		tx.update(sets, { factory, name }, { look, looking: true });
		tx.start(job, { factory, name, look }, { key: look });
	};
	return {
		add: async ({ factory, repository, commit = "" }, ctx) => {
			// Read before it counts: a commit that isn't the set's own, or can't be had, leaves all as it was.
			const skills = commit === "" ? [] : await skillsAt(parts, { factory, repository, commit }, ctx);
			return self.tx(async (tx) => {
				const name = repository.toLowerCase();
				const there = await all(
					tx.rows(
						sets,
						query(SkillSets).where((row) => eq(row.factory, factory)),
					),
				);
				const known = there.find((row) => row.name === name);
				if (known !== undefined && commit === "") throw refusal("twice");
				if (known?.commit === commit) return null;
				const place = Math.max(-1, ...there.map((row) => row.place)) + 1;
				tx.put(sets, { ...NEW, factory, name, repository, place: known?.place ?? place, commit, skills });
				start(tx, factory, name);
				return null;
			}, ctx);
		},
		remove: ({ factory, repository }, ctx) =>
			self.tx(async (tx) => {
				tx.delete(sets, { factory, name: repository.toLowerCase() });
				return null;
			}, ctx),
		order: ({ factory, repositories }, ctx) =>
			self.tx(async (tx) => {
				const mine = query(SkillSets)
					.where((row) => eq(row.factory, factory))
					.orderBy((row) => row.place, "asc");
				const there = await all(tx.rows(sets, mine));
				for (const [place, { name }] of inOrder(there, repositories).entries())
					tx.update(sets, { factory, name }, { place });
				return null;
			}, ctx),
		look: ({ factory, repository }, ctx) =>
			self.tx(async (tx) => {
				const name = repository.toLowerCase();
				const row = await tx.get(sets, { factory, name });
				if (row !== undefined && !row.looking) start(tx, factory, name);
				return null;
			}, ctx),
		takeNewer: ({ factory, repository, commit }, ctx) =>
			self.tx(async (tx) => {
				const at = { factory, name: repository.toLowerCase() };
				const row = await tx.get(sets, at);
				if (row === undefined || row.newer !== commit) throw refusal("newerGone");
				tx.update(sets, at, { commit, skills: row.newerSkills, newer: "", newerSkills: [] });
				return null;
			}, ctx),
	};
}

const NEW: Omit<SkillSetLine, "factory" | "name" | "repository" | "place"> = {
	commit: "",
	skills: [],
	newer: "",
	newerSkills: [],
	look: "",
	looking: false,
	failure: "",
};

type At = { readonly factory: FactoryId; readonly repository: string };

/** Has `ask` ask the engine for skills, in the folder of `factory`; `undefined`: the factory is gone. */
async function asked<T>(
	{ factories, reach }: Parts,
	factory: FactoryId,
	ask: (
		engine: Engine,
		read: (repository: string, commit: string) => Promise<StoredSkill[]>,
		run: RunProgram,
	) => Promise<T>,
	ctx: Context,
) {
	const whose = await factories.whose({ factory }, ctx);
	const location = (await factories.kept.one.page({ factory }, 1, ctx)).items[0]?.settings.location ?? null;
	if (whose === null) return undefined;
	const at = { ...whose, location };
	return askEngine(
		reach,
		at,
		(engine, run) => {
			const read = async (repository: string, commit: string) => {
				const { skills } = await engine.readSkillSet(run, location?.folder ?? "", repository, commit);
				return skills.map((skill) => ({ ...skill, requires: [...skill.requires] }));
			};
			return ask(engine, read, run);
		},
		ctx,
	);
}

/** The skills of a set at a commit; refused where they can't be had. */
async function skillsAt(
	parts: Parts,
	{ factory, repository, commit }: At & { readonly commit: string },
	ctx: Context,
): Promise<StoredSkill[]> {
	const said = await asked(parts, factory, (_engine, read) => read(repository, commit), ctx);
	if (said === undefined) return [];
	if (said.kind === "failed") throw setNotTaken(said.text);
	return said.answer;
}

/** The job that looks at a set. The first look takes it as it is; a later one only says what is newer. */
function lookJob(parts: Parts) {
	const { self, sets, factories } = parts;
	return self.job(SkillLook, {
		run: async ({ factory, name, look }, ctx) => {
			const row = await self.tx((tx) => tx.get(sets, { factory, name }), ctx);
			if (row?.look !== look) return {};
			const found = await asked(
				parts,
				factory,
				async (engine, read, run) => {
					const newest = await engine.newestSkillSet(run, row.repository);
					if (newest === row.commit) return { newer: "", newerSkills: [] };
					const skills = await read(row.repository, newest);
					return row.commit === "" ? { commit: newest, skills } : { newer: newest, newerSkills: skills };
				},
				ctx,
			);
			if (found === undefined) return {};
			await self.tx(async (tx) => {
				const now = await tx.get(sets, { factory, name });
				if (now?.look !== look) return;
				if (found.kind === "failed") tx.update(sets, { factory, name }, { failure: found.text });
				else tx.update(sets, { factory, name }, { failure: "", ...found.answer });
			}, ctx);
			await factories.skillsChanged({ factory }, ctx);
			return {};
		},
		finish: async (outcome, tx) => {
			const { factory, name, look } = outcome.args;
			if ((await tx.get(sets, { factory, name }))?.look !== look) return;
			const broken = outcome.kind === "failed" ? { failure: "The look at it broke off." } : {};
			tx.update(sets, { factory, name }, { looking: false, ...broken });
		},
	});
}

function shown(row: SkillSetLine): SkillSet {
	const { repository, commit, looking, failure, skills, newer, newerSkills } = row;
	return {
		repository,
		commit: commit === "" ? null : commit,
		looking,
		failure: failure === "" ? null : failure,
		skills: skills.map(({ name, description, requires, problem }) => ({
			name,
			description,
			requires,
			problem,
			fits: [],
		})),
		newer: newer === "" ? null : { commit: newer, changed: changedIn(skills, newerSkills) },
	};
}

/** The names of the skills that are new, gone or different. */
function changedIn(before: readonly StoredSkill[], after: readonly StoredSkill[]): string[] {
	const trees = new Map(before.map(({ name, tree }) => [name, tree]));
	const names = new Set(after.map(({ name }) => name));
	return [
		...after.filter(({ name, tree }) => trees.get(name) !== tree).map(({ name }) => name),
		...before.filter(({ name }) => !names.has(name)).map(({ name }) => name),
	];
}
