// What a store of 0.0.2, with its look before building, still holds: it opens, the work it looked at waits to be built,
// its factory, sets of skills and cards are read as they are, and a session that looked stands in nobody's way.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	type ColumnsOf,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	method,
	obj,
	query,
	type RowOf,
	str,
} from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { all } from "../../shared/all.ts";
import { onStore } from "../../shared/test/on-store.ts";
import { Items, ItemsWithCheck } from "../item-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import { FirstSkillSets, SkillSets, SkillSetsWithPaths } from "../skill-tables.ts";
import { FirstStepRows, StepRows, StepRowsWithSkills } from "../step-store.ts";
import { Factories, FactoriesWithCheck, Questions } from "../tables.ts";
import { issue, issues, nothing, SHOP, start, World } from "./kit.ts";
import { factoryLine, itemLine, questionLine } from "./rows.ts";

const Store = factoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), look: method(obj({}), str()) },
});

type OldItem = RowOf<ColumnsOf<typeof ItemsWithCheck>>["item"];

/** A line as 0.0.2 stored it. */
function wish(number: number, state: string) {
	const { turn: _turn, item, ...line } = itemLine(issue({ key: `acme/shop#${number}`, number }));
	const {
		sensitive: _sensitive,
		asks: _asks,
		passedHead: _passed,
		found: _found,
		taught: _taught,
		rule: _rule,
		askedAt: _askedAt,
		outdated: _outdated,
		...known
	} = item;
	return { ...line, item: { ...known, state, tries: 1, checked: "1a", groundwork: null } as OldItem };
}

const SET = {
	factory: factoryLine().factory,
	name: "acme/skills",
	repository: "acme/skills",
	place: 0,
	commit: "a".repeat(40),
	newer: "",
	newerSkills: [],
	look: "",
	looking: false,
	failure: "",
};
const STYLE = { name: "style", description: "", requires: [], path: "style/SKILL.md", tree: "t1", problem: null };
/** What was set for a step, with a skill chosen for it. */
const STEP = {
	factory: factoryLine().factory,
	step: "review",
	model: null,
	thinking: "low",
	minutes: 30,
	skills: ["style"],
} as const;

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items] = [self.table(FactoriesWithCheck), self.table(ItemsWithCheck)];
		const [questions, sets] = [self.table(Questions), self.table(FirstSkillSets)];
		const steps = self.table(FirstStepRows);
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					const { gaveLookBack: _gave, ...factory } = factoryLine();
					tx.put(factories, { ...factory, agents: 2, check: true });
					tx.put(items, wish(7, "checking"));
					tx.put(items, wish(8, "asked-to-build"));
					tx.put(items, wish(9, "proposed"));
					tx.put(questions, questionLine({ question: "q8", key: "acme/shop#8", card: "check" }));
					tx.put(sets, { ...SET, skills: [STYLE] });
					tx.put(steps, { ...STEP, tries: 3, skills: [...STEP.skills] });
					return null;
				}, ctx),
			look: async () => "",
		};
	});
});

/** The last version that carried skills itself. */
const carrying = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [sets, steps] = [self.table(SkillSetsWithPaths), self.table(StepRowsWithSkills)];
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(sets, { ...SET, skills: [{ ...STYLE, paths: ["*.css"] }] });
					tx.put(steps, { ...STEP, skills: [...STEP.skills] });
					return null;
				}, ctx),
			look: async () => "",
		};
	});
});

const now = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items] = [self.table(Factories), self.table(Items)];
		const [questions, sets] = [self.table(Questions), self.table(SkillSets)];
		const steps = self.table(StepRows);
		return {
			write: async () => null,
			look: (_args, ctx) =>
				self.tx(async (tx) => {
					const found = {
						factories: (await all(tx.rows(factories, query(Factories)))).map(({ merge }) => merge),
						items: (await all(tx.rows(items, query(Items)))).map(({ key, item }) => [
							key,
							item.state,
							item.tries,
							"groundwork" in item,
						]),
						cards: (await all(tx.rows(questions, query(Questions)))).map(({ card }) => card),
						sets: await all(tx.rows(sets, query(SkillSets))),
						steps: await all(tx.rows(steps, query(StepRows))),
					};
					return JSON.stringify(found);
				}, ctx),
		};
	});
});

/** Writes a store with `before` and reads it with today's tables. */
async function opened(before: typeof old): Promise<Record<string, unknown>> {
	const folder = mkdtempSync(join(tmpdir(), "factory-from-002-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, before, async (host) => (await host.get(Store, {}, context)).write(context));
		return await onStore(path, now, async (host) =>
			JSON.parse(await (await host.get(Store, {}, context)).look({}, context)),
		);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

/** What is left of a set and of what a step had: the commit that was taken, and all but the skills. */
const KEPT = {
	sets: [{ factory: SET.factory, name: SET.name, repository: SET.repository, commit: SET.commit }],
	steps: [{ factory: STEP.factory, step: "review", model: null, thinking: "low", minutes: 30 }],
};

it("opens what 0.0.2 stored, with the work it looked at waiting to be built", async () => {
	assert.deepEqual(await opened(old), {
		factories: ["ask"],
		items: [
			["acme/shop#7", "found", 0, false],
			["acme/shop#8", "found", 0, false],
			["acme/shop#9", "proposed", 1, false],
		],
		cards: ["check"],
		...KEPT,
	});
});

it("opens the sets and the steps of a version that carried skills itself", async () => {
	const { sets, steps } = await opened(carrying);
	assert.deepEqual({ sets, steps }, KEPT);
});

it("starts the next agent where one of its sessions waited or ended, and reads the work its line is about", async () => {
	const world = await World.open();
	try {
		const factory = await world.factory([{ tool: "bash", input: { command: "sleep 600" } }, "Done."]);
		const items = issues(7, 8, 9);
		const [atWork, , ended] = items.map((item) => item.key);
		const begins = items.map((item) => start(item, { folder: world.clones }));
		world.says({ answer: { ...nothing, items, actions: begins } }, { answer: { ...nothing, items } });
		await world.only(factory, "code");
		await world.board(factory, "one at work, two waiting", (rows) => {
			const busy = rows.filter((row) => row.waits === "busy");
			return busy.length === 2 && rows.some((row) => row.building !== null);
		});

		// As 0.0.2 left them.
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		const sessions = '"souliane.factory.store:souliane.factory.sessions"';
		await store.exec(`UPDATE ${sessions} SET "task" = 'check'`);
		await store.exec(`UPDATE ${sessions} SET "status" = 'ended' WHERE "key" = '${ended}'`);
		await store.close();
		await world.restart();

		const { text } = await world.with(factory, (held, ctx) => held.work!({ repository: SHOP, key: atWork! }, ctx));
		assert.match(text, /^\*\*Add a gift card\*\*/);

		const next = begins.filter(({ key }) => key !== atWork);
		world.says({ answer: { ...nothing, items, actions: next } }, { answer: { ...nothing, items } });
		await world.ran(factory, "code");
		await world.board(factory, "an agent on the line of each", (rows) => rows.every((row) => row.building !== null));
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
		);
		assert.deepEqual(world.server.errors, []);
	} finally {
		await world.close();
	}
});
