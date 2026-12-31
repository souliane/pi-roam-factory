// A store that 0.0.6 wrote opens in today's code, with all that was in it: also what an older version had written, and
// nobody wrote anew since.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	arr,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	method,
	obj,
	query,
	type SessionId,
	str,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { onStore } from "../../shared/test/on-store.ts";
import { FirstItems, Items } from "../item-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import { type Count, FirstScores, Scores } from "../score-tables.ts";
import { FirstSkillSets, SkillSets } from "../skill-tables.ts";
import { FirstStepRows, StepRows } from "../step-store.ts";
import {
	Factories,
	FirstFactories,
	FirstRepositories,
	Loops,
	Questions,
	Repositories,
	Sessions,
	TakenSteps,
} from "../tables.ts";
import { issue, SHOP } from "./kit.ts";
import { factoryLine, itemLine, questionLine, repositoryLine, sessionLine, THING } from "./rows.ts";
import { ago } from "./sample.ts";

// The store's own name: so its tables are the plugin's.
const Store = factoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), read: method(obj({}), arr(unknown())) },
});

const { item: newest, ...line } = itemLine(issue());
const {
	repairs: _repairs,
	newestWord: _newestWord,
	lacksRepair: _lacksRepair,
	resumedAt: _resumedAt,
	asks: _asks,
	...item
} = newest;
const { gaveLookBack: _gave, ...factory } = factoryLine();
const taken = {
	factory: THING,
	name: SHOP,
	key: `${SHOP}#7`,
	at: ago(5),
	order: 0,
	from: "found",
	to: "building",
	when: "Coding is due",
	only: "",
	by: "factory",
	note: "An agent builds it.",
} as const;
const step = { ...taken, session: "" as SessionId, words: "" };
const loop = { factory: THING, loop: "code", place: 0, on: true, instruction: "Build." };

/** A table this plugin had once, and has no more: the loops people made are a plugin of their own now. */
const Gone = factoryPlugin.table("own-loops", { version: 2, columns: { loop: str(), name: str() }, key: ["loop"] });

const counted = {
	repository: SHOP,
	kind: "pull",
	number: 8,
	title: "Add a gift card",
	url: null,
	branch: "factory/7-x",
	began: ago(90),
	whole: true,
	ending: "merged",
	ended: ago(5),
	cameBack: null,
	rounds: 3,
	idleRounds: 1,
	firstPassed: false,
	cost: 0.5,
} as const satisfies Count;

/** What nothing read, and was counted all the same. */
const uncounted = {
	waitingSince: null,
	waited: 60_000,
	cards: 1,
	tries: 2,
	findings: 4,
	models: { code: { model: "m-1", effort: "high" }, review: null },
} as const;

const scored = { factory: THING, name: SHOP, key: `${SHOP}#8` };
/** A set of skills and a step's settings, with what is no longer kept of them. */
const SET = { factory: THING, name: "acme/skills", repository: "acme/skills", commit: "a".repeat(40) };
const SKILL = {
	name: "style",
	description: "",
	requires: [],
	path: "style/SKILL.md",
	tree: "t1",
	problem: null,
	paths: [],
};
const LOOKED = { place: 0, skills: [SKILL], newer: "", newerSkills: [], look: "", looking: false, failure: "" };
const STEP = { factory: THING, step: "review", model: null, thinking: "low", minutes: 30 } as const;

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [self.table(FirstFactories), self.table(FirstItems), self.table(Sessions)];
		const [questions, repositories] = [self.table(Questions), self.table(FirstRepositories)];
		const [gone, scores] = [self.table(Gone), self.table(FirstScores)];
		const [steps, loops] = [self.table(TakenSteps), self.table(Loops)];
		const [sets, settings] = [self.table(FirstSkillSets), self.table(FirstStepRows)];
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(gone, { loop: "l1", name: "Press review" });
					tx.put(factories, factory);
					tx.put(items, { ...line, item });
					tx.put(sessions, sessionLine());
					tx.put(questions, questionLine());
					tx.put(repositories, repositoryLine());
					tx.put(steps, step);
					tx.put(scores, { ...scored, count: { ...counted, ...uncounted } });
					tx.put(loops, loop);
					tx.put(sets, { ...SET, ...LOOKED });
					tx.put(settings, { ...STEP, skills: ["style"] });
					return null;
				}, ctx),
			read: async () => [],
		};
	});
});

const now = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [self.table(Factories), self.table(Items), self.table(Sessions)];
		const [questions, repositories, scores] = [self.table(Questions), self.table(Repositories), self.table(Scores)];
		const [steps, loops] = [self.table(TakenSteps), self.table(Loops)];
		const [sets, settings] = [self.table(SkillSets), self.table(StepRows)];
		return {
			write: async () => null,
			read: (_args, ctx) =>
				self.tx(
					async (tx) => [
						...(await tx.page(factories, query(Factories), 10)).items,
						...(await tx.page(items, query(Items), 10)).items,
						...(await tx.page(sessions, query(Sessions), 10)).items,
						...(await tx.page(questions, query(Questions), 10)).items,
						...(await tx.page(repositories, query(Repositories), 10)).items,
						...(await tx.page(scores, query(Scores), 10)).items,
						...(await tx.page(steps, query(TakenSteps), 10)).items,
						...(await tx.page(loops, query(Loops), 10)).items,
						...(await tx.page(sets, query(SkillSets), 10)).items,
						...(await tx.page(settings, query(StepRows), 10)).items,
					],
					ctx,
				),
		};
	});
});

/** Writes a store as 0.0.6 did, has `change` make it older by hand, and reads it with today's tables. */
async function opened(change: string): Promise<readonly unknown[]> {
	const folder = mkdtempSync(join(tmpdir(), "factory-store-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const store = await openNodeSqliteDatabase(path);
		await store.exec(change);
		await store.close();
		return await onStore(path, now, async (host) => (await host.get(Store, {}, context)).read({}, context));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

it("opens what 0.0.6 stored", async () => {
	assert.deepEqual(await opened("SELECT 1"), [
		factoryLine(),
		itemLine(issue()),
		sessionLine(),
		questionLine(),
		repositoryLine(),
		{ ...scored, count: counted },
		step,
		loop,
		SET,
		STEP,
	]);
});

it("reads a piece of work and its counts that a version before 0.0.6 wrote", async () => {
	const { key, kind, number, title, url, state: _state, head, branch, tries, rounds, shown, since, note } = item;
	const first = { key, kind, number, title, url, state: "checking", head, branch, tries, rounds, shown, since, note };
	const count = { ...counted, ...uncounted, reviews: 3 };
	const cell = (value: object) => `'${JSON.stringify(value).replaceAll("'", "''")}'`;
	const table = (name: string) => `"souliane.factory.store:souliane.factory.${name}"`;
	const every = [
		"factories",
		"items",
		"loops",
		"questions",
		"repositories",
		"scores",
		"sessions",
		"skill-sets",
		"step-settings",
		"steps",
	];
	const rows = await opened(
		// A row keeps the version it was written with until somebody writes it anew.
		`${every.map((name) => `UPDATE ${table(name)} SET "$v" = 1;`).join("\n")}
		UPDATE ${table("items")} SET "item" = ${cell({ ...first, checked: "1a" })}, "item$v" = 6;
		UPDATE ${table("scores")} SET "count" = ${cell(count)}, "count$v" = 1;`,
	);
	// What GitHub said before counts as a stranger's until it is looked at again, and work that was looked at waits.
	assert.deepEqual(rows[1], itemLine(issue({ isByOutsider: true, state: "found", tries: 0, note: "" })));
	assert.deepEqual(rows[5], { ...scored, count: counted });
	assert.deepEqual(
		[rows[0], ...rows.slice(2, 5), ...rows.slice(6)],
		[factoryLine(), sessionLine(), questionLine(), repositoryLine(), step, loop, SET, STEP],
	);
});

it("drops what a loop said of a branch's protection, which the check alone says now", async () => {
	const url = "https://github.com/acme/shop";
	const unprotected = { text: "The branch main of acme/shop is not protected.", url: `${url}/settings/branches` };
	const approval = { text: "acme/shop demands an approval by somebody else.", url: `${url}/pull/12` };
	const noClone = { text: "The clone isn't there, so finished work can't be cleaned up." };
	const machine = [{ text: "The agents work as you on this machine." }];
	const said = {
		check: [unprotected],
		code: [unprotected],
		review: [noClone, unprotected],
		ship: [unprotected, approval],
		machine,
	};
	const folder = mkdtempSync(join(tmpdir(), "factory-store-"));
	const repositories = (table: typeof FirstRepositories | typeof Repositories) =>
		defineFacet((host) => {
			host.serve(Store, (_params, self) => {
				const rows = self.table(table as typeof FirstRepositories);
				return {
					write: (ctx) =>
						self.tx(async (tx) => {
							tx.put(rows, repositoryLine({ warnings: said }));
							return null;
						}, ctx),
					read: (_args, ctx) =>
						self.tx(
							async (tx) => [...(await tx.page(rows, query(table as typeof FirstRepositories), 10)).items],
							ctx,
						),
				};
			});
		});
	try {
		const path = join(folder, "store.db");
		const before = repositories(FirstRepositories);
		await onStore(path, before, async (host) => (await host.get(Store, {}, context)).write(context));
		const rows = await onStore(path, repositories(Repositories), async (host) =>
			(await host.get(Store, {}, context)).read({}, context),
		);
		const warnings = { check: [unprotected], code: [], review: [noClone], ship: [approval], machine };
		assert.deepEqual(rows, [repositoryLine({ warnings })]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
