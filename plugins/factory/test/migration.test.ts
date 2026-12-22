// A store that the tables' version 1 wrote opens in today's code, with all that was in it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	arr,
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	type Facet,
	type Host,
	method,
	obj,
	openStore,
	type PiRoamPrincipal,
	query,
	Server,
	sqliteBackend,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { FirstOwnLoops, FirstOwnRuns, OwnLoops, OwnRuns } from "../own-loop-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import {
	Factories,
	FirstFactories,
	FirstItems,
	FirstQuestions,
	FirstRepositories,
	FirstSessions,
	Items,
	Questions,
	Repositories,
	Sessions,
} from "../tables.ts";
import { issue } from "./kit.ts";
import {
	factoryLine,
	itemLine,
	ownLoopLine,
	ownRunLine,
	questionLine,
	repositoryLine,
	sessionLine,
	THING,
} from "./rows.ts";

// The store's own name: so its tables are the plugin's.
const Store = factoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), read: method(obj({}), arr(unknown())) },
});

const { busy: _busy, cost: _cost, item: newest, ...line } = itemLine(issue());
const { told: _told, forPerson: _forPerson, repairedHead: _repairedHead, visible: _visible, ...item } = newest;
const itemV1 = { ...line, item };
const { env: _env, person: _p, workspace: _w, machine: _m, over: _o, archived: _a, ...sessionV1 } = sessionLine();
const { pause: _pause, pausedUntil: _until, ...factoryV1 } = factoryLine();

const { waits: _waits, ...ownLoopV1 } = ownLoopLine();
const { session: _session, request: _request, ...questionV1 } = questionLine();
const { setupUntil: _setup, withoutSetup: _without, ...repositoryV3 } = repositoryLine();
const {
	setupCause: _cause,
	setupFailedAt: _failed,
	setupBase: _base,
	setupRepair: _repair,
	...repositoryV1
} = repositoryV3;
const { archivedAt: _at, left: _left, ...ownRunV1 } = ownRunLine();

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [
			self.table(FirstFactories),
			self.table(FirstItems),
			self.table(FirstSessions),
		];
		const [questions, repositories] = [self.table(FirstQuestions), self.table(FirstRepositories)];
		const [ownLoops, ownRuns] = [self.table(FirstOwnLoops), self.table(FirstOwnRuns)];
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(factories, factoryV1);
					tx.put(items, itemV1);
					tx.put(sessions, sessionV1);
					tx.put(questions, questionV1);
					tx.put(repositories, repositoryV1);
					tx.put(ownLoops, ownLoopV1);
					tx.put(ownRuns, ownRunV1);
					return null;
				}, ctx),
			read: async () => [],
		};
	});
});

const now = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const [factories, items, sessions] = [self.table(Factories), self.table(Items), self.table(Sessions)];
		const [questions, repositories] = [self.table(Questions), self.table(Repositories)];
		const [ownLoops, ownRuns] = [self.table(OwnLoops), self.table(OwnRuns)];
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
						...(await tx.page(ownLoops, query(OwnLoops), 10)).items,
						...(await tx.page(ownRuns, query(OwnRuns), 10)).items,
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
		await on(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const rows = await on(path, now, async (host) => (await host.get(Store, {}, context)).read({}, context));
		assert.equal(THING, factoryV1.factory);
		assert.deepEqual(rows, [
			factoryLine(),
			itemLine(issue()),
			sessionLine(),
			questionLine(),
			repositoryLine(),
			ownLoopLine(),
			ownRunLine(),
		]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** Runs `work` on a host over the store at `path` with `facet` loaded. */
async function on<T>(
	path: string,
	facet: Facet<PiRoamPrincipal>,
	work: (host: Host<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "factory", facet }], context);
		return await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}
