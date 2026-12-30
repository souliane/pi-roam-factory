// A store that the tables' version 1 wrote opens in today's code, with all that was in it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	arr,
	bool,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	EpochMs,
	evolveTable,
	int,
	json,
	map,
	method,
	nul,
	num,
	obj,
	query,
	type SessionId,
	str,
	union,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { onStore } from "../../shared/test/on-store.ts";
import { FactoryId } from "../contract.ts";
import { FirstItems, Items } from "../item-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import { type Count, Scores } from "../score-tables.ts";
import {
	Factories,
	FirstFactories,
	FirstLoops,
	FirstQuestions,
	FirstRepositories,
	FirstSessions,
	FirstTakenSteps,
	Loops,
	Questions,
	Repositories,
	RepositoriesWithRepair,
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

const { busy: _busy, cost: _cost, turn: _turn, item: newest, ...line } = itemLine(issue());
const {
	told: _told,
	forPerson: _forPerson,
	repairedHead: _repairedHead,
	redAtRepair: _redAtRepair,
	visible: _visible,
	isByOutsider: _isBy,
	setupFails: _setupFails,
	sensitive: _sensitive,
	asks: _asks,
	passedHead: _passedHead,
	found: _found,
	taught: _taught,
	rule: _rule,
	askedAt: _askedAt,
	outdated: _outdated,
	...item
} = newest;
const itemV1 = { ...line, item };
const {
	env: _env,
	person: _p,
	workspace: _w,
	machine: _m,
	over: _o,
	archived: _a,
	madeAt: _made,
	...sessionV1
} = sessionLine();
const {
	pause: _pause,
	pausedUntil: _until,
	chatsHandOver: _chats,
	gaveLookBack: _gave,
	...sinceTheFirst
} = factoryLine();
// Version 1 had the number of agents at once, which a person set.
const factoryV1 = { ...sinceTheFirst, agents: 7 };

const {
	session: _session,
	request: _request,
	words: _words,
	status: _status,
	wordsDecide: _wordsDecide,
	...questionV1
} = questionLine();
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
const stepV1 = { ...taken, session: "" as SessionId };
const { setupUntil: _setup, withoutSetup: _without, ...repositoryV3 } = repositoryLine();
const {
	setupCause: _cause,
	setupFailedAt: _failed,
	setupBase: _base,
	setupRepair: _repair,
	...repositoryV1
} = repositoryV3;

/** A loop as version 1 stored it: with how often it looks, which a person had set. */
const loopV2 = { factory: THING, loop: "code", place: 0, on: true, instruction: "Build." };
const loopV1 = { ...loopV2, everyMinutes: 60 };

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

/** What nothing read, and was counted all the same: `reviews` in version 1, the rest in version 2, too. */
const uncounted = {
	waitingSince: null,
	waited: 60_000,
	cards: 1,
	tries: 2,
	findings: 4,
	models: { code: { model: "m-1", effort: "high" }, review: null },
};

/** Version 1 of the counts for the score, as 0.0.2 wrote them: with how many reviews there were. */
const FIRST_COUNT = {
	repository: str(),
	kind: str(),
	number: union([int(), nul()]),
	title: str(),
	url: union([str(), nul()]),
	branch: union([str(), nul()]),
	began: EpochMs,
	whole: bool(),
	ending: str(),
	ended: union([EpochMs, nul()]),
	cameBack: union([EpochMs, nul()]),
	waitingSince: union([EpochMs, nul()]),
	waited: int(),
	cards: int(),
	tries: int(),
	rounds: int(),
	idleRounds: int(),
	reviews: int(),
	findings: int(),
	firstPassed: union([bool(), nul()]),
	cost: num(),
	models: map(union([obj({ model: str(), effort: str() }), nul()])),
};
const FirstCount = obj(FIRST_COUNT);
const FirstScores = factoryPlugin.table("scores", {
	version: 1,
	columns: { factory: FactoryId, name: str(), key: str(), count: json(FirstCount, { version: 1 }) },
	key: ["factory", "name", "key"],
});
const scored = { factory: THING, name: SHOP, key: `${SHOP}#8` };
/** Version 2: without the number of reviews. */
const { reviews: _reviews, ...SECOND_COUNT } = FIRST_COUNT;
const SecondScores = evolveTable(FirstScores, (t) => t.json("count", json(obj(SECOND_COUNT), { version: 2 })));

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [
			self.table(FirstFactories),
			self.table(FirstItems),
			self.table(FirstSessions),
		];
		const [questions, repositories] = [self.table(FirstQuestions), self.table(FirstRepositories)];
		const [gone, scores] = [self.table(Gone), self.table(FirstScores)];
		const steps = self.table(FirstTakenSteps);
		const loops = self.table(FirstLoops);
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(gone, { loop: "l1", name: "Press review" });
					tx.put(factories, factoryV1);
					tx.put(items, itemV1);
					tx.put(sessions, sessionV1);
					tx.put(questions, questionV1);
					tx.put(repositories, repositoryV1);
					tx.put(steps, stepV1);
					tx.put(scores, { ...scored, count: { ...counted, ...uncounted, reviews: 3 } });
					tx.put(loops, loopV1);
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
		const steps = self.table(TakenSteps);
		const loops = self.table(Loops);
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
					],
					ctx,
				),
		};
	});
});

it("opens what version 1 stored", async () => {
	const folder = mkdtempSync(join(tmpdir(), "factory-store-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const rows = await onStore(path, now, async (host) => (await host.get(Store, {}, context)).read({}, context));
		assert.equal(THING, factoryV1.factory);
		assert.deepEqual(rows, [
			factoryLine(),
			// What GitHub said before counts as a stranger's until it is looked at again.
			itemLine(issue({ isByOutsider: true })),
			sessionLine(),
			questionLine(),
			repositoryLine(),
			{ ...scored, count: counted },
			{ ...stepV1, words: "" },
			loopV2,
		]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

it("opens the counts that version 2 stored", async () => {
	const folder = mkdtempSync(join(tmpdir(), "factory-store-"));
	const counts = (table: typeof SecondScores | typeof Scores) =>
		defineFacet((host) => {
			host.serve(Store, (_params, self) => {
				const scores = self.table(table as typeof SecondScores);
				return {
					write: (ctx) =>
						self.tx(async (tx) => {
							tx.put(scores, { ...scored, count: { ...counted, ...uncounted } });
							return null;
						}, ctx),
					read: (_args, ctx) =>
						self.tx(
							async (tx) => [...(await tx.page(scores, query(table as typeof SecondScores), 10)).items],
							ctx,
						),
				};
			});
		});
	try {
		const path = join(folder, "store.db");
		await onStore(path, counts(SecondScores), async (host) => (await host.get(Store, {}, context)).write(context));
		const rows = await onStore(path, counts(Scores), async (host) =>
			(await host.get(Store, {}, context)).read({}, context),
		);
		assert.deepEqual(rows, [{ ...scored, count: counted }]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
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
	const repositories = (table: typeof RepositoriesWithRepair | typeof Repositories) =>
		defineFacet((host) => {
			host.serve(Store, (_params, self) => {
				const rows = self.table(table as typeof RepositoriesWithRepair);
				return {
					write: (ctx) =>
						self.tx(async (tx) => {
							tx.put(rows, repositoryLine({ warnings: said }));
							return null;
						}, ctx),
					read: (_args, ctx) =>
						self.tx(
							async (tx) => [...(await tx.page(rows, query(table as typeof RepositoriesWithRepair), 10)).items],
							ctx,
						),
				};
			});
		});
	try {
		const path = join(folder, "store.db");
		const before = repositories(RepositoriesWithRepair);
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
