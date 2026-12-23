// Which members of a kind of thing no tick gives. Pi Roam opens those to everybody who sees the thing, also to somebody who
// may only look, and nothing says so. Looked at where each kind is declared, so none is missed, however it is written; and
// here, before anything is published, since a throw in the declaration itself would keep a whole plugin from loading.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { ROOT } from "../repository.ts";

type Kind = {
	readonly state?: object;
	readonly methods?: object;
	readonly events?: object;
	readonly ticks?: Readonly<Record<string, { readonly gives?: readonly string[] }>>;
};

type Declare = (name: string, kind: Kind) => unknown;

const PLUGINS = join(ROOT, "plugins");
const WAYS = ["thing", "workspace"] as const;
const DECLARES = /\.(thing|workspace)\(\s*"/g;

function openMembers({ state = {}, methods = {}, events = {}, ticks = {} }: Kind): readonly string[] {
	const given = new Set(Object.values(ticks).flatMap(({ gives = [] }) => gives));
	return [state, methods, events].flatMap((part) => Object.keys(part)).filter((member) => !given.has(member));
}

/** Every kind `plugin` declares, by its name. */
async function kindsOf(plugin: string): Promise<ReadonlyMap<string, Kind>> {
	const kinds = new Map<string, Kind>();
	const load = async (file: string): Promise<object> => import(pathToFileURL(join(PLUGINS, plugin, file)).href);
	const objects = Object.values(await load("plugin.ts")).filter((made) => typeof made === "object" && made !== null);
	for (const made of objects)
		for (const way of WAYS) {
			const declare: unknown = Reflect.get(made, way);
			if (typeof declare !== "function") continue;
			const heard: Declare = (name, kind) => {
				kinds.set(name, kind);
				return Reflect.apply(declare, made, [name, kind]);
			};
			assert.ok(Reflect.set(made, way, heard), `${plugin}: ${way} can't be listened to`);
		}
	for (const file of filesThatDeclare(plugin)) await load(file);
	return kinds;
}

function filesThatDeclare(plugin: string): readonly string[] {
	return readdirSync(join(PLUGINS, plugin)).filter((file) => file.endsWith(".ts") && declaredIn(plugin, file) > 0);
}

function declaredIn(plugin: string, file: string): number {
	return [...readFileSync(join(PLUGINS, plugin, file), "utf8").matchAll(DECLARES)].length;
}

it("are found among the state, the methods and the events", () => {
	const kind = {
		state: { list: 1 },
		methods: { add: 1, order: 1 },
		events: { rang: 1 },
		ticks: { change: { gives: ["list", "add"] } },
	};
	assert.deepEqual(openMembers(kind), ["order", "rang"]);
	assert.deepEqual(openMembers({ methods: { add: 1 } }), ["add"]);
});

for (const plugin of readdirSync(PLUGINS).filter((name) => existsSync(join(PLUGINS, name, "plugin.ts"))))
	it(`are none in ${plugin}`, async () => {
		const kinds = await kindsOf(plugin);
		const written = filesThatDeclare(plugin).reduce((sum, file) => sum + declaredIn(plugin, file), 0);
		assert.equal(kinds.size, written, "each kind that is written there is heard");
		const open = [...kinds].flatMap(([name, kind]) => openMembers(kind).map((member) => `${name}: ${member}`));
		assert.deepEqual(open, [], "everybody who sees the thing could use these: give each by a tick");
	});
