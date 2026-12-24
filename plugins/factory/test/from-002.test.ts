// What 0.0.2 may have left of its look before building: its store opens, the work waits to be built, the card is taken
// back, and the session that looks is stopped without the engine hearing of it.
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
	type RequestId,
	type RowOf,
	type SessionId,
	str,
} from "@earendil-works/pi-roam/v1";
import { all } from "../../shared/all.ts";
import { onStore } from "../../shared/test/on-store.ts";
import { clearTheLook, isGoneLook } from "../gone-look.ts";
import { ItemsWithCheck } from "../item-tables.ts";
import { Withdraw } from "../jobs.ts";
import { factoryPlugin } from "../plugin.ts";
import { FirstSkillSets, SessionSkills, SkillSets } from "../skill-tables.ts";
import { openParts, type Parts } from "../store-parts.ts";
import { FactoriesWithCheck, Questions, Repositories, Sessions, TakenSteps } from "../tables.ts";
import { issue } from "./kit.ts";
import { factoryLine, itemLine, questionLine, repositoryLine, sessionLine } from "./rows.ts";

const Store = factoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), look: method(obj({}), str()) },
});

const LOOKING = "looking" as SessionId;
const DONE = "done" as SessionId;
const CARD = "card" as RequestId;

type OldItem = RowOf<ColumnsOf<typeof ItemsWithCheck>>["item"];

/** A line as 0.0.2 stored it. */
function wish(number: number, state: string, change: Partial<ReturnType<typeof itemLine>> = {}) {
	const { turn: _turn, item, ...line } = itemLine(issue({ key: `acme/shop#${number}`, number }), change);
	const {
		sensitive: _sensitive,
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

/** Which skills the agent of `run` had. */
function had(run: string, task: "code") {
	const at = { factory: factoryLine().factory, name: "acme/shop", key: "acme/shop#7", at: factoryLine().readAt };
	return { ...at, run, task, skills: [] };
}

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [
			self.table(FactoriesWithCheck),
			self.table(ItemsWithCheck),
			self.table(Sessions),
		];
		const [questions, repositories, steps] = [
			self.table(Questions),
			self.table(Repositories),
			self.table(TakenSteps),
		];
		const skills = self.table(SessionSkills);
		const sets = self.table(FirstSkillSets);
		const check = "check" as never;
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(factories, { ...factoryLine(), agents: 2, check: true });
					tx.put(repositories, repositoryLine());
					tx.put(items, wish(7, "checking", { building: LOOKING }));
					tx.put(items, wish(8, "asked-to-build", { building: DONE, request: CARD }));
					tx.put(items, wish(9, "proposed"));
					tx.put(sessions, sessionLine({ run: "r7", task: check, status: "working", session: LOOKING }));
					tx.put(sessions, sessionLine({ run: "r8", task: check, status: "ended", session: DONE }));
					tx.put(sessions, sessionLine({ run: "r6", task: check, status: "waiting" }));
					tx.put(sessions, sessionLine({ run: "r9", status: "working" }));
					tx.put(questions, questionLine({ question: "q8", key: "acme/shop#8", card: check, request: CARD }));
					tx.put(questions, questionLine({ question: "q9", key: "acme/shop#9" }));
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
					// Its session was deleted after its days, long before the update.
					tx.put(skills, had("r1", check));
					tx.put(skills, had("r7", check));
					tx.put(skills, had("r9", "code"));
					tx.put(steps, {
						factory: factoryLine().factory,
						name: "acme/shop",
						key: "acme/shop#7",
						at: factoryLine().readAt,
						order: 0,
						from: "found",
						to: "checking" as never,
						when: "Coding is due",
						only: "",
						by: "factory",
						note: "",
						session: LOOKING,
					});
					return null;
				}, ctx),
			look: async () => "",
		};
	});
});

const now = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		// Clearing up asks nothing of the machine or the engine, which nobody serves here.
		const alone = { table: self.table.bind(self), tx: self.tx.bind(self), registry: () => ({ value: null }) };
		const sets = self.table(SkillSets);
		const parts: Parts = openParts(alone as unknown as typeof self);
		const withdrawn: string[] = [];
		parts.jobs.withdraw = self.job(Withdraw, {
			run: async ({ request }) => {
				withdrawn.push(request);
				return {};
			},
		});
		const { rows } = parts;
		return {
			write: (ctx) =>
				// Twice: a server may stop between.
				parts
					.tx(async (tx) => clearTheLook(parts, tx), ctx)
					.then(() =>
						parts.tx(async (tx) => {
							await clearTheLook(parts, tx);
							return null;
						}, ctx),
					),
			look: (_args, ctx) =>
				parts.tx(async (tx) => {
					const at = { factory: factoryLine().factory, name: "acme/shop" };
					const items = (await rows.itemsAt(tx, at)).map((row) => [
						row.key,
						row.item.state,
						row.item.tries,
						row.building,
						row.request,
						"groundwork" in row.item,
					]);
					const sessions = (await rows.sessionsAt(tx, at)).map((row) => [row.run, row.status, isGoneLook(row)]);
					const questions = (await rows.questionsAt(tx, at)).map(({ question }) => question);
					const skills = (await all(tx.rows(rows.sessionSkills, query(SessionSkills)))).map(({ run }) => run);
					const [set] = await all(tx.rows(sets, query(SkillSets)));
					const paths = set?.skills.map((skill) => skill.paths);
					return JSON.stringify({ items, sessions, questions, skills, paths, withdrawn });
				}, ctx),
		};
	});
});

it("clears away what 0.0.2 left of its look before building, and touches nothing else", async () => {
	const folder = mkdtempSync(join(tmpdir(), "factory-from-002-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const left = await onStore(path, now, async (host) => {
			const store = await host.get(Store, {}, context);
			await store.write(context);
			let said = JSON.parse(await store.look({}, context));
			while (said.withdrawn.length === 0) said = JSON.parse(await store.look({}, context));
			return said;
		});
		assert.deepEqual(left, {
			items: [
				["acme/shop#7", "found", 0, "", "", false],
				["acme/shop#8", "found", 0, "", "", false],
				["acme/shop#9", "proposed", 1, "", "", false],
			],
			sessions: [
				["r6", "told", true],
				["r7", "halting", true],
				["r8", "told", true],
				["r9", "working", false],
			],
			questions: ["q9"],
			skills: ["r9"],
			paths: [null],
			withdrawn: [CARD],
		});
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
