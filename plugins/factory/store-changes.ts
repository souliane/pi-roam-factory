// What people change in a factory: its making and its end, its loops, its repositories, its tickets and its settings. Each is
// one transaction, after which the routine looks at once.

import {
	type Context,
	epochNow,
	type Implementation,
	invalid,
	NO_TIME,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { type FactoryId, LOOPS, type Settings, type TicketId } from "./contract.ts";
import type { FactoryStore } from "./own.server.ts";
import { chosenOf, loopsOn, newTicketLine, notListed, refusal, settingsOf } from "./rows.ts";
import { nextRun } from "./schedule.ts";
import { forgetScores } from "./score-note.ts";
import { SHIPPED, SHIPPED_MINUTES } from "./shipped.ts";
import { checkAgain, findAgain, forgetItem, goOn, list, NEW_REPOSITORY, tellSoon, unlist } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { FactoryLine, LoopLine, LoopRunLine, RepositoryLine } from "./tables.ts";
import { ticketKey } from "./ticks.ts";

type Members = Implementation<typeof FactoryStore>;

/** Runs `fn` over a factory that is there, then lets the routine look at once. */
export async function change<T>(
	{ rows, pulse, tx }: Parts,
	factory: FactoryId,
	fn: (tx: Tx, row: FactoryLine) => Promise<T>,
	ctx: Context,
): Promise<T> {
	try {
		return await tx(async (own) => {
			const row = await own.get(rows.factories, { factory });
			if (row === undefined) throw invalid("args", "souliane.factory: this factory is gone");
			return fn(own, row);
		}, ctx);
	} finally {
		pulse.beat();
	}
}

/** The making of a factory, its end, and its settings. */
export function factoryChanges(parts: Parts): Pick<Members, "make" | "forget" | "change" | "placed" | "places"> {
	const { rows, tx } = parts;
	return {
		make: (given, ctx) => tx((own) => made(parts, own, given), ctx),
		forget: ({ factory }, ctx) => tx((own) => forgotten(parts, own, factory), ctx),
		// The location comes placed on its machine, never as it was typed.
		change: ({ factory, change: { location: _typed, ...rest }, moved }, ctx) =>
			change(parts, factory, (own, row) => changed(parts, own, row, { ...rest, ...moved }), ctx),
		places: (_none, ctx) =>
			tx(async (own) => (await rows.everyFactory(own)).map(({ workspace }) => ({ workspace })), ctx),
		placed: ({ factory, workspace }, ctx) =>
			tx(async (own) => {
				const row = await own.get(rows.factories, { factory });
				if (row !== undefined && row.workspace !== workspace)
					own.update(rows.factories, { factory }, { workspace });
				return null;
			}, ctx),
	};
}

/** Keeps a new factory: its settings, its loops, its repositories. */
async function made(
	parts: Parts,
	tx: Tx,
	{ factory, workspace, person, location, repositories, preset, model }: Parameters<Members["make"]>[0],
): Promise<null> {
	const { rows } = parts;
	tx.put(rows.factories, {
		...newFactory(factory),
		workspace,
		person,
		location: location ?? null,
		model: model ?? null,
	});
	const on = loopsOn(preset ?? "off");
	const loops = LOOPS.map((loop, place) => ({ factory, loop, place, on: on.includes(loop) }));
	for (const line of loops) tx.put(rows.loops, { ...line, everyMinutes: SHIPPED_MINUTES, instruction: "" });
	const listed = await rows.everyRepository(tx);
	const each = new Map(repositories.map((repository) => [repository.toLowerCase(), repository]));
	for (const [name, repository] of each) {
		const folder = folderFor(repository, listed, factory);
		list(parts, tx, { factory, repository, folder, shown: null }, { loops, located: location !== undefined });
		listed.push({ ...NEW_REPOSITORY, factory, name, repository, folder });
	}
	return null;
}

async function forgotten(parts: Parts, tx: Tx, factory: FactoryId): Promise<null> {
	const { rows } = parts;
	for (const { name } of await rows.repositoriesOf(tx, factory)) await unlist(parts, tx, { factory, name });
	for (const { loop } of await rows.loopsOf(tx, factory)) tx.delete(rows.loops, { factory, loop });
	for (const { ticket } of await rows.ticketsOf(tx, factory)) tx.delete(rows.tickets, { factory, ticket });
	await forgetScores(tx, rows.scores, factory);
	tx.delete(rows.factories, { factory });
	return null;
}

async function changed(parts: Parts, tx: Tx, row: FactoryLine, set: Partial<FactoryLine>): Promise<Settings> {
	const { factory } = row;
	if (Object.keys(set).length > 0) tx.update(parts.rows.factories, { factory }, set);
	// Something may be right now that wasn't: look at once, and tell what still isn't.
	const isNewStart = set.model !== undefined || set.location !== undefined;
	if (isNewStart) goOn(parts, tx, factory);
	if (isNewStart || set.label !== undefined) await checkAll(parts, tx, factory);
	return settingsOf({ ...row, ...set });
}

async function checkAll(parts: Parts, tx: Tx, factory: FactoryId): Promise<void> {
	for (const { name } of await parts.rows.repositoriesOf(tx, factory)) checkAgain(parts, tx, { factory, name });
}

/** A factory nobody set anything in. */
function newFactory(factory: FactoryId): Omit<FactoryLine, "workspace" | "person" | "location"> {
	return {
		...SHIPPED,
		factory,
		privateWords: [],
		reading: false,
		readAt: NO_TIME,
		readFailure: null,
		found: [],
		pause: "",
		pausedUntil: NO_TIME,
	};
}

/** The loops: which run, when, and with what instruction. */
export function loopChanges(parts: Parts): Pick<Members, "choosePreset" | "switchLoop" | "runNow" | "changeLoop"> {
	const { rows } = parts;
	const loopThere = async (tx: Tx, factory: FactoryId, loop: string): Promise<LoopLine> => {
		const line = await tx.get(rows.loops, { factory, loop });
		if (line === undefined) throw refusal("noLoop");
		return line;
	};
	return {
		choosePreset: ({ factory, preset }, ctx) => {
			const on = loopsOn(preset);
			return change(parts, factory, (tx) => switched(parts, tx, factory, (loop) => on.includes(loop)), ctx);
		},
		switchLoop: ({ factory, loop, on }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					await loopThere(tx, factory, loop);
					return switched(parts, tx, factory, (each) => (each === loop ? on : undefined));
				},
				ctx,
			),
		runNow: ({ factory, loop, repository }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					await loopThere(tx, factory, loop);
					const only = repository?.toLowerCase();
					const runs = (await rows.loopRunsOf(tx, factory)).filter(
						(row) => row.loop === loop && (only === undefined || row.name === only),
					);
					if (repository !== undefined && runs.length === 0) throw notListed(repository);
					for (const { name } of runs) tx.update(rows.loopRuns, { factory, name, loop }, { wanted: "hand" });
					return null;
				},
				ctx,
			),
		changeLoop: ({ factory, loop, everyMinutes, instruction }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					const line = await loopThere(tx, factory, loop);
					if (instruction !== undefined) tx.update(rows.loops, { factory, loop }, { instruction });
					if (everyMinutes !== undefined) await retimed(parts, tx, line, everyMinutes);
					return null;
				},
				ctx,
			),
	};
}

/** Has a loop run every `everyMinutes` from its last run on. */
async function retimed({ rows }: Parts, tx: Tx, { factory, loop, on }: LoopLine, everyMinutes: number): Promise<void> {
	tx.update(rows.loops, { factory, loop }, { everyMinutes });
	const ran = (row: LoopRunLine) => row.loop === loop && row.lastRunAt !== NO_TIME;
	const runs = on ? (await rows.loopRunsOf(tx, factory)).filter(ran) : [];
	for (const { name, lastRunAt, failures } of runs) {
		const nextRunAt = nextRun(lastRunAt, everyMinutes, failures);
		tx.update(rows.loopRuns, { factory, name, loop }, { nextRunAt });
	}
}

/** Switches loops: `on` says which; one that is as asked already stays as it is. */
async function switched(
	{ rows }: Parts,
	tx: Tx,
	factory: FactoryId,
	on: (loop: string) => boolean | undefined,
): Promise<null> {
	const runs = await rows.loopRunsOf(tx, factory);
	for (const { loop, on: before } of await rows.loopsOf(tx, factory)) {
		const now = on(loop);
		if (now === undefined || now === before) continue;
		tx.update(rows.loops, { factory, loop }, { on: now });
		const nextRunAt = now ? epochNow() : NO_TIME;
		for (const { name } of runs.filter((run) => run.loop === loop))
			tx.update(rows.loopRuns, { factory, name, loop }, { nextRunAt, failures: 0 });
	}
	return null;
}

/** Does `act` to a repository that is on the list. */
function onListed(
	parts: Parts,
	{ factory, repository }: { readonly factory: FactoryId; readonly repository: string },
	act: (tx: Tx, at: At) => void,
	ctx: Context,
): Promise<null> {
	return change(
		parts,
		factory,
		async (tx) => {
			const at = { factory, name: repository.toLowerCase() };
			if ((await tx.get(parts.rows.repositories, at)) === undefined) throw notListed(repository);
			act(tx, at);
			return null;
		},
		ctx,
	);
}

/** The list of repositories. */
export function repositoryChanges(
	parts: Parts,
): Pick<Members, "check" | "find" | "addRepository" | "removeRepository" | "changeRepository"> {
	const { rows } = parts;
	return {
		check: ({ factory, repository }, ctx) =>
			onListed(parts, { factory, repository }, (tx, at) => checkAgain(parts, tx, at), ctx),
		changeRepository: ({ factory, repository, picturesOnGitHub }, ctx) =>
			onListed(
				parts,
				{ factory, repository },
				(tx, at) => tx.update(rows.repositories, at, { picturesOnGitHub }),
				ctx,
			),
		find: ({ factory }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					findAgain(parts, tx, factory);
					return null;
				},
				ctx,
			),
		addRepository: ({ factory, repository, folder }, ctx) =>
			change(
				parts,
				factory,
				async (tx, { found, location }) => {
					const name = repository.toLowerCase();
					if ((await tx.get(rows.repositories, { factory, name })) !== undefined) throw refusal("twice");
					const own = folderFor(repository, await rows.everyRepository(tx), factory);
					const shown = found.find((each) => each.repository.toLowerCase() === name)?.public ?? null;
					const loops = await rows.loopsOf(tx, factory);
					const located = location !== null;
					list(parts, tx, { factory, repository, folder: folder ?? own, shown }, { loops, located });
					if (shown === null && located) findAgain(parts, tx, factory);
					return null;
				},
				ctx,
			),
		removeRepository: ({ factory, repository }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					await unlist(parts, tx, { factory, name: repository.toLowerCase() });
					return null;
				},
				ctx,
			),
	};
}

/** The tickets. */
export function ticketChanges(parts: Parts): Pick<Members, "createTicket" | "closeTicket"> {
	const { rows } = parts;
	return {
		createTicket: ({ factory, ticket: written, by }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					const chosen = chosenOf(await rows.repositoriesOf(tx, factory), written);
					const now = epochNow();
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: this makes the ticket's id.
					const ticket = uuidv7() as TicketId;
					const { title, text } = written;
					const repositories = chosen.map(({ repository }) => repository);
					tx.put(rows.tickets, { factory, ticket, title, text, createdAt: now, by, repositories });
					const isOn = (await tx.get(rows.loops, { factory, loop: "code" }))?.on;
					for (const { name, repository } of chosen) {
						tx.put(rows.items, newTicketLine({ factory, name, repository, ticket, title, now }));
						// Off, it waits: the loop's next run finds it.
						if (isOn) tx.update(rows.loopRuns, { factory, name, loop: "code" }, { nextRunAt: now });
					}
					return { ticket, repositories };
				},
				ctx,
			),
		closeTicket: ({ factory, ticket }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					const row = await tx.get(rows.tickets, { factory, ticket });
					if (row === undefined) return null;
					tx.delete(rows.tickets, { factory, ticket });
					for (const each of row.repositories) {
						const at = { factory, name: each.toLowerCase() };
						const item = { ...at, key: ticketKey(each, ticket) };
						// Nothing began there: the engine need not know. Else it ends what it began.
						if ((await tx.get(rows.items, item))?.item.state === "found") forgetItem(parts, tx, item);
						await tellSoon(parts, tx, at, "code");
					}
					return null;
				},
				ctx,
			),
	};
}

/**
 * The folder of a new repository's clone below the settings' one: its name, with its owner where that name is taken.
 * Refused while another factory works on the repository.
 */
function folderFor(repository: string, listed: readonly RepositoryLine[], factory: FactoryId): string {
	if (listed.some(({ name }) => name === repository.toLowerCase())) throw refusal("elsewhere");
	const [owner = "", short = ""] = repository.split("/");
	const taken = listed.some((each) => each.factory === factory && each.name.endsWith(`/${short.toLowerCase()}`));
	return taken ? `${owner}-${short}` : "";
}
