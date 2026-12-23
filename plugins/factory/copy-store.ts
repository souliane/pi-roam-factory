// Keeps a copy of each factory's settings in its folder, written anew after a change, and finds the one that a factory
// left there before. Deleting a factory therefore loses no settings (`engine/settings-copy.ts`).

import {
	type ColumnsOf,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	NO_TIME,
	type PiRoamPrincipal,
	query,
	type RowOf,
	reportError,
	type StoreSelf,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { LoopsAnywhere } from "../loops/contract.server.ts";
import { Pulse } from "../shared/pulse.ts";
import { type Code, codeOf, type Now } from "./code.ts";
import { filesOf } from "./code-files.ts";
import { all } from "./code-parts.ts";
import { readCode } from "./code-read.ts";
import { codeOut } from "./code-stored.ts";
import { FactoryId, LOOPS } from "./contract.ts";
import { CopyStore } from "./copy-store.server.ts";
import type { SettingsCopy } from "./copy-sync.ts";
import { askEngine, EngineInUse, type Reach } from "./engine-call.ts";
import { FactoryStore } from "./own.server.ts";
import { factoryPlugin } from "./plugin.ts";
import { timeOrNull } from "./rows.ts";
import { SkillStore } from "./skill-store.server.ts";
import { stepsOf } from "./step-members.ts";
import { StepStore } from "./step-store.server.ts";
import { STEPS } from "./steps.ts";

/** How soon after a change the copy is written, and the longest pause after a machine that could not be reached. */
const CLOCK_MS = 10_000;
const PAUSE_MOST_MS = 3_600_000;

/** More than a factory has of either. */
const ROWS_MAX = 1000;

export const SettingsCopies = factoryPlugin.table("settings-copies", {
	version: 1,
	columns: {
		factory: FactoryId,
		workspace: WorkspaceId,
		/** The machine and folder it was looked in for an older copy, and its own is in; `""`: none yet. */
		folder: str(),
		/** What was written last, as JSON; `""`: nothing yet. */
		written: str(),
		writtenAt: EpochMs,
		/** Why it could not be written; `""`: it was. */
		failure: str(),
		/** The settings from before, as `codeOut`; `""`: none, or a person took or left them. */
		before: str(),
		beforeAt: EpochMs,
	},
	key: ["factory"],
});

type CopyLine = RowOf<ColumnsOf<typeof SettingsCopies>>;

/** Serves `CopyStore` on `facet`. */
export function serveCopyStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(CopyStore, (_params, self) => {
		const parts = openParts(self);
		const { copies, pulse } = parts;
		self.onLive((ctx) => keepWriting(parts, ctx));
		return {
			copy: self.queries(
				copies,
				{ map: shown },
				{ of: ({ factory }) => query(SettingsCopies).where((row) => eq(row.factory, factory)) },
			),
			placed: async ({ factory, workspace }, ctx) => {
				await self.tx(async (tx) => {
					const row = await tx.get(copies, { factory });
					if (row === undefined) tx.put(copies, { ...NEW, factory, workspace });
					else if (row.workspace !== workspace) tx.update(copies, { factory }, { workspace });
				}, ctx);
				pulse.beat();
				return null;
			},
			leaveBefore: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(copies, { factory })) !== undefined) tx.update(copies, { factory }, { before: "" });
					return null;
				}, ctx),
			forget: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(copies, { factory });
					return null;
				}, ctx),
		};
	});
}

const NEW: Omit<CopyLine, "factory" | "workspace"> = {
	folder: "",
	written: "",
	writtenAt: NO_TIME,
	failure: "",
	before: "",
	beforeAt: NO_TIME,
};

function shown({ writtenAt, failure, before, beforeAt }: CopyLine) {
	return {
		copy: { writtenAt: timeOrNull(writtenAt), failure: failure === "" ? null : failure } satisfies SettingsCopy,
		before: before === "" ? null : { code: before, at: beforeAt },
	};
}

type Parts = ReturnType<typeof openParts>;

function openParts(self: StoreSelf<PiRoamPrincipal>) {
	const runtime = self.registry(ServerRuntime);
	const machines = self.registry(MachineConnections);
	const engine = self.registry(EngineInUse);
	const reach: Reach = { host: () => runtime.value.host, keep: () => machines.value, engine: () => engine.value };
	return {
		self,
		reach,
		copies: self.table(SettingsCopies),
		factories: self.get(FactoryStore, {}),
		steps: self.get(StepStore, {}),
		skills: self.get(SkillStore, {}),
		loops: self.get(LoopsAnywhere, {}),
		pulse: new Pulse(),
	};
}

type Pause = { readonly ms: number; readonly until: number };

/** Looks at every factory again and again; one whose machine can't be reached waits longer each time. */
async function keepWriting(parts: Parts, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { self, copies, pulse } = parts;
	const pauses = new Map<FactoryId, Pause>();
	for (; ; await pulse.next(CLOCK_MS, ctx)) {
		const rows = await self.tx((tx) => all(tx.rows(copies, query(SettingsCopies))), ctx);
		for (const row of rows.filter(({ factory }) => (pauses.get(factory)?.until ?? 0) <= epochNow())) {
			const { factory } = row;
			const failure = await kept(parts, row, rows, ctx);
			if (failure === "") pauses.delete(factory);
			else pauses.set(factory, longer(pauses.get(factory)));
			if (failure !== row.failure) await update(parts, factory, { failure }, ctx);
		}
	}
}

function longer(pause: Pause = { ms: CLOCK_MS, until: 0 }): Pause {
	const ms = Math.min(pause.ms * 2, PAUSE_MOST_MS);
	return { ms, until: epochNow() + ms };
}

/** Writes the copy of one factory if it isn't as it is now; answers why it could not, `""`: it is. */
async function kept(
	parts: Parts,
	row: CopyLine,
	others: readonly CopyLine[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	try {
		const now = await nowOf(parts, row, ctx);
		const whose = await parts.factories.whose({ factory: row.factory }, ctx);
		if (now === undefined || whose === null || now.settings.location === null) return "";
		const { machine, folder } = now.settings.location;
		const at = { ...whose, location: { machine, folder } };
		const place = `${machine} ${folder}`;
		const but = others.map(({ factory }) => factory);
		const failure = row.folder === place ? "" : await lookForOlder(parts, at, { row, place, but }, ctx);
		return failure === ""
			? await written(parts, at, { ...row, isHere: row.folder === place }, codeOf(now), ctx)
			: failure;
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		reportError("souliane.factory: a copy of the settings could not be written", error, ctx);
		return "Something went wrong here.";
	}
}

/** Writes `code` unless it stands there already; `isHere`: what was written last is in this folder. */
async function written(
	parts: Parts,
	at: Place,
	row: CopyLine & { readonly isHere: boolean },
	code: Code,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	const text = JSON.stringify(code);
	if (row.isHere && text === row.written) return "";
	const copy = { from: row.factory, writtenAt: epochNow(), files: filesOf(code) };
	const said = await askEngine(parts.reach, at, (use, run) => use.writeCopy(run, at.location.folder, copy), ctx);
	if (said.kind === "failed") return said.text;
	await update(parts, row.factory, { written: text, writtenAt: copy.writtenAt }, ctx);
	return "";
}

type Place = Parameters<typeof askEngine>[1] & { readonly location: { readonly folder: string } };

type Older = { readonly row: CopyLine; readonly place: string; readonly but: readonly FactoryId[] };

/** Looks once in a folder for what a factory left there before; answers why it could not. */
async function lookForOlder(
	parts: Parts,
	at: Place,
	{ row, place, but }: Older,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string> {
	const { folder } = at.location;
	const said = await askEngine(parts.reach, at, (use, run) => use.newestCopy(run, folder, but), ctx);
	if (said.kind === "failed") return said.text;
	const read = said.answer === null ? undefined : readCode(said.answer.files);
	const before = read?.kind === "read" ? codeOut(read.code) : "";
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: `epochNow` wrote it
	const beforeAt = (said.answer?.writtenAt ?? NO_TIME) as EpochMs;
	// What was written before is in the other folder: until it is written here, too, nothing is.
	await update(parts, row.factory, { folder: place, written: "", before, beforeAt }, ctx);
	return "";
}

function update({ self, copies }: Parts, factory: FactoryId, change: Partial<CopyLine>, ctx: Ctx<PiRoamPrincipal>) {
	return self.tx(async (tx) => {
		// It may be deleted by now.
		if ((await tx.get(copies, { factory })) !== undefined) tx.update(copies, { factory }, change);
	}, ctx);
}

/** The factory as it is now, whoever may see it; `undefined`: it is gone. */
async function nowOf(
	{ factories, steps, loops, skills }: Parts,
	{ factory, workspace }: CopyLine,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Now | undefined> {
	const one = { factory };
	const [kept] = (await factories.kept.one.page(one, 1, ctx)).items;
	if (kept === undefined) return undefined;
	const { settings } = kept;
	return {
		settings,
		steps: stepsOf((await steps.set.of.page(one, STEPS.length, ctx)).items, settings),
		loops: (await factories.loops.of.page(one, LOOPS.length, ctx)).items,
		ownLoops: (await loops.of.of.page({ workspace }, ROWS_MAX, ctx)).items,
		repositories: (await factories.repositories.of.page(one, ROWS_MAX, ctx)).items,
		skillSets: (await skills.sets.of.page(one, ROWS_MAX, ctx)).items,
		skillFits: (await skills.fits.of.page(one, ROWS_MAX, ctx)).items,
	};
}
