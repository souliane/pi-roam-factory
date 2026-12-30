// A list of loops as its holders see it: its members over the store, and what a caller must be allowed beyond its ticks:
// who chooses a folder on a machine must be allowed to use that machine. And what another plugin may ask
// (`contract.server.ts`), and where each list is when people move it.

import {
	type Caller,
	type Ctx,
	type FacetHost,
	forbidden,
	type Implementation,
	idOf,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	SelectionList,
	ThingsList,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { makeThing, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { eachChange } from "../shared/each-change.ts";
import { usable } from "../shared/machine-use.ts";
import { LoopsAnywhere } from "./contract.server.ts";
import { type Loop, type LoopId, type LoopsId, LoopsKind, type NewLoop } from "./contract.ts";
import { EveryList } from "./lists.ts";
import { messages } from "./messages.ts";
import { LoopStore } from "./own.server.ts";
import { loopsPlugin } from "./plugin.ts";
import { placedWhen } from "./times.ts";

/** More loops than one list has. */
const ROWS_MAX = 1000;

/** Serves the kind on `host`. */
export function serveLoops(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, LoopsKind, {
		implement: ({ thing: list, workspace, caller, self }) => {
			const store = self.get(LoopStore, {});
			const loops = self.liveQuery(store.loops.of, { list }, { first: ROWS_MAX });
			return {
				loops: () => self.derive([loops], ([{ rows }]) => rows),
				switchLoop: async ({ loop, on }, ctx) => {
					if (on) await mustHaveModel(modelOf(loops.value.rows, loop), workspace, ctx);
					return store.switch({ list, loop, on }, ctx);
				},
				runLoop: async ({ loop }, ctx) => {
					await mustHaveModel(modelOf(loops.value.rows, loop), workspace, ctx);
					return store.run({ list, loop }, ctx);
				},
				addLoop: async (loop, ctx) => {
					const person = personOf(caller);
					return store.add({ list, workspace, person, ...(await placed(loop, workspace, caller, ctx)) }, ctx);
				},
				changeLoop: async ({ loop, change: { when, location, ...rest } }, ctx) => {
					const at =
						location === undefined || location === null
							? location
							: await usable(workspace, location, caller, ctx);
					const set = {
						...rest,
						...(when === undefined ? {} : { when: placedWhen(when) }),
						...(at === undefined ? {} : { location: at }),
					};
					return store.change({ list, loop, person: personOf(caller), ...set }, ctx);
				},
				removeLoop: (args, ctx) => store.remove({ list, ...args }, ctx),
			};
		},
		making: async ({ thing: list, workspace, input: { loops = [] }, by }, ctx) => {
			const store = await ctx.get(LoopStore, {});
			await store.make({ list, workspace }, ctx);
			for (const loop of loops) {
				if (by.kind !== "person") throw forbidden("souliane.loops: a person says what a loop does");
				const caller = { kind: "person", person: by.person } as const;
				await store.add(
					{ list, workspace, person: by.person, ...(await placed(loop, workspace, caller, ctx)) },
					ctx,
				);
			}
		},
		deleted: async (list, ctx) => {
			await (await ctx.get(LoopStore, {})).forget({ list }, ctx);
		},
	});
	host.serve(LoopsAnywhere, (_params, self) => anywhere(self.get(LoopStore, {})));
	host.serve(Whereabouts, (_params, self) => {
		self.onLive(followLists);
		return {};
	});
}

/** What another plugin's server code may ask and do, over the store. */
function anywhere(store: Reference<typeof LoopStore>): Implementation<typeof LoopsAnywhere, Ctx<PiRoamPrincipal>> {
	const { here, allOff, started, remove } = store;
	return {
		of: here,
		allOff,
		started,
		remove,
		add: async ({ workspace, person, loop, make }, ctx) => {
			if (!(await store.hasModel({ workspace }, ctx))) return false;
			const list = await firstList(workspace, person, ctx);
			const kept = await placed(make, workspace, { kind: "person", person }, ctx);
			await store.add({ list, loop, workspace, person, ...kept }, ctx);
			return true;
		},
	};
}

/** The first list right in `workspace`; where there is none, one that is made in `person`'s name. */
async function firstList(workspace: WorkspaceId, person: PersonId, ctx: Ctx<PiRoamPrincipal>): Promise<LoopsId> {
	const { list } = await ctx.get(ThingsList, { workspace, kind: LoopsKind.name, from: "here" });
	const [there] = (await until(list, () => true, ctx)).rows;
	const found = there && idOf(LoopsKind, there);
	if (found !== undefined) return found;
	const made = { workspace, name: "Loops", input: {}, by: { kind: "person", person } } as const;
	return (await makeThing(await ctx.get(Things, {}), LoopsKind, made, ctx)).thing;
}

/** A new loop as it is kept: its zone and its folder checked, for `caller`. */
async function placed(
	{ when, location, model, on, ...given }: NewLoop,
	workspace: WorkspaceId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
) {
	const at = location === undefined ? {} : { location: await usable(workspace, location, caller, ctx) };
	if (on === true) await mustHaveModel(model ?? null, workspace, ctx);
	return { ...given, when: placedWhen(when), model: model ?? null, on: on ?? false, ...at };
}

/** The model chosen for `loop`; `null`: none, it thinks with what a new session there starts with. */
function modelOf(loops: readonly Loop[], loop: LoopId): Loop["model"] {
	return loops.find((each) => each.loop === loop)?.model ?? null;
}

/** Refuses to let a loop run that would have no model to think with. */
async function mustHaveModel(model: Loop["model"], workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	if (model === null && !(await (await ctx.get(LoopStore, {})).hasModel({ workspace }, ctx)))
		throw invalid("args", "souliane.loops: a loop needs a model", { message: messages.message("modelFirst") });
}

/** Follows where the lists are. */
const Whereabouts = loopsPlugin.local("whereabouts", { version: 1, params: {}, members: {} });

/** Notes each list's place whenever the lists change, for as long as `ctx` lasts. */
async function followLists(ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const pi = await (await ctx.get(Things, {})).pi({}, ctx);
	const every = await ctx.get(SelectionList, { workspace: pi, selection: EveryList.name, screen: "loops" });
	await eachChange(
		every.list,
		async ({ rows, moreAfter }) => {
			for (const { row, parent } of rows) {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: the Selection lists this kind only.
				const list = row as LoopsId;
				await (await ctx.get(LoopStore, {})).placed({ list, workspace: parent }, ctx);
			}
			if (moreAfter) await every.more(ctx);
		},
		ctx,
	);
}

function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person") throw forbidden("souliane.loops: a person says what a loop does");
	return caller.person;
}
