// Each step between two versions of a piece of work, by itself: what a version before stored opens as this one has it. Chord
// holds each answer against the version's own shape, and here stands what the new fields say.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
	type ColumnsOf,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	method,
	obj,
	query,
	type RowOf,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { onStore } from "../../shared/test/on-store.ts";
import {
	FirstItems,
	ItemsWithAuthor,
	ItemsWithCheck,
	ItemsWithSeen,
	ItemsWithSetup,
	ItemsWithVisible,
} from "../item-tables.ts";
import { factoryPlugin } from "../plugin.ts";
import { issue } from "./kit.ts";
import { itemLine } from "./rows.ts";

// The store's own name: so its table is the plugin's.
const Store = factoryPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), read: method(obj({}), unknown()) },
});

type Version = typeof FirstItems;

/** A facet that keeps its items as `version` has them, and writes `row`. */
function storeAt(version: Version, row?: RowOf<ColumnsOf<Version>>) {
	return defineFacet((host) => {
		host.serve(Store, (_params, self) => {
			const items = self.table(version);
			return {
				write: (ctx) =>
					self.tx(async (tx) => {
						if (row !== undefined) tx.put(items, row);
						return null;
					}, ctx),
				read: (_args, ctx) =>
					self.tx(async (tx) => (await tx.page(items, query(version), 1)).items[0]?.item ?? null, ctx),
			};
		});
	});
}

const { busy: _busy, cost: _cost, turn: _turn, item: newest, ...line } = itemLine(issue());
const { key, kind, number, title, url, state, head, branch, tries, rounds, shown, since, note } = newest;
const { weakened, secret, leftovers } = newest;
/** What every version has. */
const FIRST = {
	key,
	kind,
	number,
	title,
	url,
	state,
	head,
	branch,
	tries,
	rounds,
	shown,
	since,
	note,
	weakened,
	secret,
	leftovers,
};

const THIRD = { ...FIRST, told: null };
const FOURTH = { ...THIRD, forPerson: null, repairedHead: null, visible: [] };
// It came from GitHub, and nobody noted who wrote it: a stranger's, until it is looked at again.
const FIFTH = { ...FOURTH, isByOutsider: true };
const SIXTH = { ...FIFTH, setupFails: null };
const SEVENTH = { ...SIXTH, checked: null, groundwork: null };

const VERSIONS: readonly (readonly [number, Version, object])[] = [
	[1, FirstItems, FIRST],
	[3, ItemsWithSeen as unknown as Version, THIRD],
	[4, ItemsWithVisible as unknown as Version, FOURTH],
	[5, ItemsWithAuthor as unknown as Version, FIFTH],
	[6, ItemsWithSetup as unknown as Version, SIXTH],
	[7, ItemsWithCheck as unknown as Version, SEVENTH],
];

/** What `to` reads of a piece of work that `from` stored as `item`. */
async function read(from: Version, item: object, to: Version): Promise<unknown> {
	const folder = mkdtempSync(join(tmpdir(), "factory-steps-"));
	try {
		const path = join(folder, "store.db");
		const later = from === FirstItems ? {} : { busy: "", cost: 0 };
		const row = { ...line, ...later, item } as unknown as RowOf<ColumnsOf<Version>>;
		await onStore(path, storeAt(from, row), async (host) => (await host.get(Store, {}, context)).write(context));
		return await onStore(path, storeAt(to), async (host) => (await host.get(Store, {}, context)).read({}, context));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

describe("a piece of work", () => {
	for (const [at, [to, table, expected]] of VERSIONS.entries())
		for (const [from, before, stored] of VERSIONS.slice(0, at))
			it(`of version ${from} opens in version ${to}`, async () => {
				assert.deepEqual(await read(before, stored, table), expected);
			});

	it("whose author was known keeps that", async () => {
		const ours = { isByOutsider: false };
		assert.deepEqual(
			await read(ItemsWithAuthor as unknown as Version, { ...FIFTH, ...ours }, ItemsWithSetup as unknown as Version),
			{ ...SIXTH, ...ours },
		);
	});
});
