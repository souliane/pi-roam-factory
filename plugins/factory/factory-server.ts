// A factory as its holders see it: its members over the store, and what a caller must be allowed beyond its ticks. Two
// things need more than a tick: who chooses a folder on a machine must be allowed to use that machine, and a session
// the factory started itself writes no ticket (a stranger's text could otherwise turn into one).

import {
	type Caller,
	type Ctx,
	type FacetHost,
	forbidden,
	type Implementation,
	type InputOf,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { People, type ThingImplementArgs, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { LoopsAnywhere } from "../loops/contract.server.ts";
import { startFolder, usable } from "../shared/machine-use.ts";
import { codeMembers } from "./code-members.ts";
import { CodeStore } from "./code-store.server.ts";
import { type FactoryId, FactoryKind, PRESETS } from "./contract.ts";
import { CopyStore } from "./copy-store.server.ts";
import { figuresOf } from "./figures.ts";
import { messages } from "./messages.ts";
import { noMachine } from "./no-machine.ts";
import { mustHaveModels } from "./no-session.ts";
import { FactoryStore } from "./own.server.ts";
import { PictureStore } from "./picture-store.server.ts";
import { loopsOn } from "./rows.ts";
import { setsWithFits, skillMembers } from "./skill-members.ts";
import { SkillStore } from "./skill-store.server.ts";
import { statusText } from "./status-text.ts";
import { changeStep, stepsOf } from "./step-members.ts";
import { StepStore } from "./step-store.server.ts";
import { inEffect, STEPS } from "./steps.ts";

/** Serves the factory kind on `host`. */
export function serveFactory(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, FactoryKind, {
		implement: (given) => {
			const held = openHeld(given);
			return {
				...stateOf(held),
				...loopMembers(held),
				...ticketMembers(held),
				...pictureMembers(held),
				...settingMembers(held),
				...codeMembers({ ...held, store: held.codeStore }),
				...skillMembers({ ...held, store: held.skillStore, factories: held.store }),
				leaveBefore: (ctx) => held.copyStore.leaveBefore({ factory: held.factory }, ctx),
			};
		},
		making: async ({ thing: factory, workspace, input, by }, ctx) => {
			if (by.kind !== "person") throw forbidden("souliane.factory: a person makes a factory");
			const caller = { kind: "person", person: by.person } as const;
			const location = await checked(workspace, input, caller, ctx);
			const repositories = input.repositories ?? [];
			await (await ctx.get(FactoryStore, {})).make(
				{
					factory,
					workspace,
					person: by.person,
					repositories,
					...(location === undefined ? {} : { location }),
					...(input.preset === undefined ? {} : { preset: input.preset }),
					...(input.model === undefined ? {} : { model: input.model }),
				},
				ctx,
			);
		},
		deleted: async (factory, ctx) => {
			await (await ctx.get(PictureStore, {})).forgetAll({ factory }, ctx);
			await (await ctx.get(StepStore, {})).forget({ factory }, ctx);
			await (await ctx.get(CopyStore, {})).forget({ factory }, ctx);
			await (await ctx.get(SkillStore, {})).forget({ factory }, ctx);
			await (await ctx.get(CodeStore, {})).forget({ factory, everything: true }, ctx);
			await (await ctx.get(FactoryStore, {})).forget({ factory }, ctx);
		},
	});
}

type Members = Omit<Implementation<typeof FactoryKind.contract, Ctx<PiRoamPrincipal>>, "name">;

/** One factory for one caller: its stores, and its rows as they change. */
type Held = ReturnType<typeof openHeld>;

function openHeld({
	thing: factory,
	workspace,
	caller,
	self,
}: ThingImplementArgs<typeof FactoryKind.contract, FactoryId>) {
	const store = self.get(FactoryStore, {});
	const others = self.get(LoopsAnywhere, {});
	const stepStore = self.get(StepStore, {});
	const codeStore = self.get(CodeStore, {});
	const copyStore = self.get(CopyStore, {});
	const skillStore = self.get(SkillStore, {});
	const one = { factory };
	return {
		factory,
		workspace,
		caller,
		self,
		store,
		others,
		stepStore,
		codeStore,
		copyStore,
		skillStore,
		kept: self.liveQuery(store.kept.one, one, { first: 1 }),
		loops: self.liveQuery(store.loops.of, one, { first: ROWS_MAX }),
		repositories: self.liveQuery(store.repositories.of, one, { first: ROWS_MAX }),
		runs: self.liveQuery(store.runs.of, one, { first: ROWS_MAX }),
		works: self.liveQuery(store.works.of, one, { first: ROWS_MAX }),
		ownLoops: self.liveQuery(others.of.of, { workspace }, { first: ROWS_MAX }),
		steps: self.liveQuery(stepStore.set.of, one, { first: ROWS_MAX }),
		skillSets: self.liveQuery(skillStore.sets.of, one, { first: ROWS_MAX }),
		skillFits: self.liveQuery(skillStore.fits.of, one, { first: ROWS_MAX }),
		copies: self.liveQuery(copyStore.copy.of, one, { first: 1 }),
		source: self.liveQuery(codeStore.source.of, one, { first: 1 }),
	};
}

/** Before a copy was thought of. */
const NO_COPY = { writtenAt: null, failure: null };

/** What its pages show. */
function stateOf(held: Held) {
	const {
		factory,
		self,
		store,
		kept,
		loops,
		repositories,
		runs,
		works,
		ownLoops,
		steps,
		source,
		copies,
		skillSets,
		skillFits,
	} = held;
	const one = { factory };
	return {
		settings: () => self.derive([kept], ([{ rows }]) => rowOf(rows).settings),
		skillSets: () => self.derive([skillSets, skillFits], ([sets, fits]) => setsWithFits(sets.rows, fits.rows)),
		skillFits: () => self.derive([skillFits], ([{ rows }]) => rows),
		copy: () => self.derive([copies], ([{ rows }]) => rows[0]?.copy ?? NO_COPY),
		before: () => self.derive([copies], ([{ rows }]) => rows[0]?.before ?? null),
		code: () => self.derive([source], ([{ rows }]) => rows[0] ?? null),
		catalog: () => self.derive([kept], ([{ rows }]) => rowOf(rows).catalog),
		pause: () => self.derive([kept], ([{ rows }]) => rowOf(rows).pause),
		steps: () => self.derive([steps, kept], ([set, { rows }]) => stepsOf(set.rows, rowOf(rows).settings)),
		loops: () => self.derive([loops], ([{ rows }]) => rows),
		preset: () =>
			self.derive([loops, ownLoops], ([{ rows }, own]) => {
				const preset = presetOf(rows.filter(({ on }) => on).map(({ loop }) => loop));
				// Off means that nothing runs, the loops people made in this place included.
				return preset === "off" && own.rows.some(({ on }) => on) ? null : preset;
			}),
		figures: () =>
			self.derive([works, runs], ([work, { rows }]) =>
				figuresOf(
					work.rows,
					rows.map(({ failure }) => ({ failing: failure !== null })),
				),
			),
		repositories: () => self.derive([repositories], ([{ rows }]) => rows),
		runs: () => self.derive([runs], ([{ rows }]) => rows),
		tickets: () => self.list("tickets", [[store.tickets.of, one]]).value,
		board: () => self.list("board", [[store.board.of, one]]).value,
	} satisfies Partial<Members>;
}

/** Which loops run, and when. */
function loopMembers({ factory, workspace, store, others, kept, steps }: Held) {
	const mayRun = async (loops: readonly string[], ctx: Ctx<PiRoamPrincipal>) => {
		const set = stepsOf(steps.value.rows, rowOf(kept.value.rows).settings);
		const theirs = STEPS.filter((step) => loops.includes(step)).map((step) => inEffect(set, step).model);
		await mustHaveModels(workspace, theirs, ctx);
	};
	return {
		choosePreset: async ({ preset }, ctx) => {
			await mayRun(loopsOn(preset), ctx);
			await store.choosePreset({ factory, preset }, ctx);
			if (preset === "off") await others.allOff({ workspace }, ctx);
			return null;
		},
		switchLoop: async (args, ctx) => {
			if (args.on) await mayRun([args.loop], ctx);
			return store.switchLoop({ factory, ...args }, ctx);
		},
		runNow: (args, ctx) => store.runNow({ factory, ...args }, ctx),
		changeLoop: ({ instruction, ...args }, ctx) =>
			store.changeLoop(
				{ factory, ...args, ...(instruction === undefined ? {} : { instruction: instruction ?? "" }) },
				ctx,
			),
	} satisfies Partial<Members>;
}

/** Its tickets, and how it stands in words: neither is for a session the factory started itself. */
function ticketMembers(held: Held) {
	const { factory, caller, store } = held;
	return {
		status: async (_args, ctx) => {
			// They read what strangers wrote, and what they say may become public.
			if (await isOurs(held, ctx))
				throw forbidden("souliane.factory: a session the factory started doesn't read how the factory stands");
			const board = (await store.board.of.page({ factory }, ROWS_MAX, ctx)).items;
			return {
				text: statusText({
					pause: rowOf(held.kept.value.rows).pause,
					loops: held.loops.value.rows,
					runs: held.runs.value.rows,
					repositories: held.repositories.value.rows,
					ownLoops: held.ownLoops.value.rows,
					board,
				}),
			};
		},
		work: async (asked, ctx) => {
			if (await isOurs(held, ctx)) throw notForOurs();
			return store.work({ factory, ...asked }, ctx);
		},
		tryAgain: async (asked, ctx) => {
			if (await isOurs(held, ctx)) throw notForOurs();
			return store.tryAgain({ factory, ...asked }, ctx);
		},
		stop: async (asked, ctx) => {
			if (await isOurs(held, ctx)) throw notForOurs();
			return store.stop({ factory, ...asked }, ctx);
		},
		createTicket: async (ticket, ctx) => {
			if (await isOurs(held, ctx))
				throw forbidden("souliane.factory: a session the factory started writes no tickets");
			return store.createTicket({ factory, ticket, by: await nameOf(caller, ctx) }, ctx);
		},
		closeTicket: (args, ctx) => store.closeTicket({ factory, ...args }, ctx),
	} satisfies Partial<Members>;
}

function notForOurs() {
	return forbidden("souliane.factory: a session the factory started doesn't look after the others");
}

/** Whether the caller is an agent of a session the factory started. */
async function isOurs({ caller, store, others }: Held, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	if (caller.kind !== "agent") return false;
	const { session } = caller;
	return (await store.started({ session }, ctx)) || (await others.started({ session }, ctx));
}

/** What a change looks like, picture by picture. */
function pictureMembers({ factory }: Held) {
	return {
		picture: async ({ picture }, ctx) => {
			const kept = await (await ctx.get(PictureStore, {})).picture({ factory, picture }, ctx);
			if (kept === null)
				throw invalid("args", "souliane.factory: no such picture", { message: messages.message("pictureGone") });
			return kept;
		},
	} satisfies Partial<Members>;
}

/** Its settings and its repositories. */
function settingMembers({ factory, workspace, caller, store, stepStore, kept }: Held) {
	return {
		changeSettings: async (change, ctx) => {
			if (change.location === undefined) return store.change({ factory, change }, ctx);
			const location = await usable(workspace, change.location, caller, ctx);
			return store.change({ factory, change, moved: { location, person: personOf(caller) } }, ctx);
		},
		changeStep: (change, ctx) =>
			changeStep(
				{ factory, settings: rowOf(kept.value.rows).settings },
				change,
				{ factory: store, steps: stepStore },
				ctx,
			),
		findRepositories: (ctx) => store.find({ factory }, ctx),
		checkRepository: (args, ctx) => store.check({ factory, ...args }, ctx),
		addRepository: async ({ repository, folder }, ctx) => {
			if (folder === undefined) return store.addRepository({ factory, repository }, ctx);
			const at = rowOf(kept.value.rows).settings.location;
			if (at === null) throw noMachine();
			const placed = await usable(workspace, { machine: at.machine, folder }, caller, ctx);
			return store.addRepository({ factory, repository, folder: placed.folder }, ctx);
		},
		changeRepository: (args, ctx) => store.changeRepository({ factory, ...args }, ctx),
		removeRepository: (args, ctx) => store.removeRepository({ factory, ...args }, ctx),
	} satisfies Partial<Members>;
}

/** More rows than a factory's lists have: 200 repositories at a make, three loops each. */
const ROWS_MAX = 5000;

/** A factory's one row: there from its make until it goes. */
function rowOf<T>(rows: readonly T[]): T {
	const [row] = rows;
	if (row === undefined) throw invalid("args", "souliane.factory: this factory is gone");
	return row;
}

/** The preset whose loops are exactly `on`; `null`: none. */
function presetOf(on: readonly string[]): string | null {
	const same = ({ loops }: (typeof PRESETS)[number]) =>
		loops.length === on.length && loops.every((loop) => on.includes(loop));
	return PRESETS.find(same)?.preset ?? null;
}

/**
 * Where a new factory works, and whether what it shall run from the start can. One that is made with its own place got
 * all this checked by that (`place-server.ts`).
 */
async function checked(
	workspace: WorkspaceId,
	{ location, preset = "off", model }: InputOf<typeof FactoryKind>,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Location | undefined> {
	const [there] = await (await ctx.get(Things, {})).archivedOf({ workspaces: [workspace] }, ctx);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: placed already, as its machine spells it.
	if (there === undefined) return location as Location | undefined;
	if (loopsOn(preset).length > 0) await mustHaveModels(workspace, [model ?? null], ctx);
	return location === undefined ? startFolder(workspace, caller, ctx) : usable(workspace, location, caller, ctx);
}

function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person") throw forbidden("souliane.factory: a person chooses the machine");
	return caller.person;
}

/** The name of who writes a ticket: the person's, or their session's. */
async function nameOf(caller: Caller, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	switch (caller.kind) {
		case "person":
			return (await (await ctx.get(People, {})).named({ person: caller.person }, ctx))?.name ?? "";
		case "agent":
			return (await until((await ctx.get(Workspace, { workspace: caller.session })).info, () => true, ctx)).name;
		case "server":
			return "Factory";
	}
}
