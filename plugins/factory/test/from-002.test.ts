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
	until,
} from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { all } from "../../shared/all.ts";
import { onStore } from "../../shared/test/on-store.ts";
import { Items, ItemsWithCheck } from "../item-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import { FirstSkillSets, SkillSets } from "../skill-tables.ts";
import { StepHistory } from "../step-history.ts";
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

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items] = [self.table(FactoriesWithCheck), self.table(ItemsWithCheck)];
		const [questions, sets] = [self.table(Questions), self.table(FirstSkillSets)];
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(factories, { ...factoryLine(), agents: 2, check: true });
					tx.put(items, wish(7, "checking"));
					tx.put(items, wish(8, "asked-to-build"));
					tx.put(items, wish(9, "proposed"));
					tx.put(questions, questionLine({ question: "q8", key: "acme/shop#8", card: "check" }));
					const style = { name: "style", description: "", requires: [], path: "style/SKILL.md", tree: "t1" };
					tx.put(sets, {
						factory: factoryLine().factory,
						name: "acme/skills",
						repository: "acme/skills",
						place: 0,
						commit: "a".repeat(40),
						skills: [{ ...style, problem: null }],
						newer: "",
						newerSkills: [],
						look: "",
						looking: false,
						failure: "",
					});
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
						paths: (await all(tx.rows(sets, query(SkillSets)))).flatMap((set) =>
							set.skills.map((skill) => skill.paths),
						),
					};
					return JSON.stringify(found);
				}, ctx),
		};
	});
});

it("opens what 0.0.2 stored, with the work it looked at waiting to be built", async () => {
	const folder = mkdtempSync(join(tmpdir(), "factory-from-002-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const found = await onStore(path, now, async (host) =>
			JSON.parse(await (await host.get(Store, {}, context)).look({}, context)),
		);
		assert.deepEqual(found, {
			factories: ["ask"],
			items: [
				["acme/shop#7", "found", 0, false],
				["acme/shop#8", "found", 0, false],
				["acme/shop#9", "proposed", 1, false],
			],
			cards: ["check"],
			paths: [null],
		});
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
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

		// As 0.0.2 left them, with the skills of the one at work, and those of one that had today's task.
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		const [sessions, had] = ["sessions", "session-skills"].map(
			(n) => `"souliane.factory.store:souliane.factory.${n}"`,
		);
		await store.exec(`UPDATE ${sessions} SET "task" = 'check'`);
		await store.exec(`UPDATE ${sessions} SET "status" = 'ended' WHERE "key" = '${ended}'`);
		for (const task of ["check", "code"])
			await store.exec(`INSERT INTO ${had} SELECT '${task}', "factory", "name", "key", '${task}', 1, '[]', 1, 1
				FROM ${sessions} WHERE "key" = '${atWork}'`);
		await store.close();
		await world.restart();

		const work = { workspace: world.pi, thing: factory, repository: SHOP, key: atWork! };
		const given = await world.as(async (ctx) =>
			until((await ctx.get(StepHistory, work)).given, (list) => list.length > 0, within("the skills", ctx)),
		);
		assert.deepEqual(
			given.map(({ task }) => task),
			["code"],
		);
		const { text } = await world.with(factory, (held, ctx) => held.work!({ repository: SHOP, key: atWork! }, ctx));
		assert.equal(text.match(/had to read/g)?.length, 1);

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
