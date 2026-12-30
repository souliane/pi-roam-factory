// What people change in a factory: its making and its end, its loops, its repositories, its tickets and its settings. Each is
// one transaction, after which the routine looks at once.

import { type Context, epochNow, type Implementation, NO_TIME, type Tx } from "@earendil-works/pi-roam/v1";
import { type FactoryId, LOOPS, type Settings } from "./contract.ts";
import type { FactoryStore } from "./own.server.ts";
import { isMore, LOOP_OFF } from "./question-keys.ts";
import { refused } from "./refused.ts";
import { chosenOf, loopsOn, settingsOf } from "./rows.ts";
import { forgetScores } from "./score-note.ts";
import { SHIPPED } from "./shipped.ts";
import { forgetSignIn } from "./sign-in.ts";
import {
	checkAgain,
	findAgain,
	forgetItem,
	goOn,
	list,
	NEW_REPOSITORY,
	takeBack,
	tellSoon,
	unlist,
	writeTicket,
} from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { FactoryLine, LoopLine, RepositoryLine } from "./tables.ts";
import { ticketKey } from "./ticks.ts";

type Members = Implementation<typeof FactoryStore>;

/** Runs `fn` over a factory that is there, then lets the routine look at once. */
async function change<T>(
	{ rows, pulse, tx }: Parts,
	factory: FactoryId,
	fn: (tx: Tx, row: FactoryLine) => Promise<T>,
	ctx: Context,
): Promise<T> {
	try {
		return await tx(async (own) => {
			const row = await own.get(rows.factories, { factory });
			if (row === undefined) throw refused("factoryGone");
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
			tx(
				async (own) => (await rows.everyFactory(own)).map(({ factory, workspace }) => ({ factory, workspace })),
				ctx,
			),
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
	for (const line of loops) tx.put(rows.loops, { ...line, instruction: "" });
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
	// It may be about a repository that isn't on the list.
	for (const row of await rows.questionsOf(tx, factory)) if (isMore(row)) await takeBack(parts, tx, row);
	for (const { loop } of await rows.loopsOf(tx, factory)) tx.delete(rows.loops, { factory, loop });
	for (const { ticket } of await rows.ticketsOf(tx, factory)) tx.delete(rows.tickets, { factory, ticket });
	await forgetScores(tx, rows.scores, factory);
	tx.delete(rows.factories, { factory });
	return null;
}

export async function changed(parts: Parts, tx: Tx, row: FactoryLine, set: Partial<FactoryLine>): Promise<Settings> {
	const { factory } = row;
	if (Object.keys(set).length > 0) tx.update(parts.rows.factories, { factory }, set);
	// Something may be right now that wasn't: look at once, and tell what still isn't.
	const isNewStart = set.model !== undefined || set.location !== undefined;
	if (isNewStart) goOn(parts, tx, factory);
	if (isNewStart || set.label !== undefined) await checkAll(parts, tx, factory);
	// The merge rule says what may go on.
	if (set.merge !== undefined) await lookAll(parts, tx, factory);
	return settingsOf({ ...row, ...set });
}

/** Has every loop that is on look, without waiting for news of GitHub. */
async function lookAll(parts: Parts, tx: Tx, factory: FactoryId): Promise<void> {
	for (const { name, loop, nextRunAt } of await parts.rows.loopRunsOf(tx, factory))
		if (nextRunAt !== NO_TIME) await tellSoon(parts, tx, { factory, name }, loop);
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
		gaveLookBack: false,
	};
}

/** One more repository on the list. */
export async function addedTo(
	parts: Parts,
	tx: Tx,
	{ factory, found, location }: FactoryLine,
	{ repository, folder }: { readonly repository: string; readonly folder?: string | undefined },
): Promise<null> {
	const { rows } = parts;
	const name = repository.toLowerCase();
	if ((await tx.get(rows.repositories, { factory, name })) !== undefined) throw refused("twice");
	const own = folderFor(repository, await rows.everyRepository(tx), factory);
	const shown = found.find((each) => each.repository.toLowerCase() === name)?.public ?? null;
	const loops = await rows.loopsOf(tx, factory);
	const located = location !== null;
	list(parts, tx, { factory, repository, folder: folder ?? own, shown }, { loops, located });
	if (shown === null && located) findAgain(parts, tx, factory);
	return null;
}

/** The loops: which run, when, and with what instruction. */
export function loopChanges(parts: Parts): Pick<Members, "choosePreset" | "switchLoop" | "runNow" | "changeLoop"> {
	const { rows } = parts;
	const loopThere = async (tx: Tx, factory: FactoryId, loop: string): Promise<LoopLine> => {
		const line = await tx.get(rows.loops, { factory, loop });
		if (line === undefined) throw refused("noLoop");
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
					if (repository !== undefined && runs.length === 0) throw refused("notListed", repository);
					for (const { name } of runs) tx.update(rows.loopRuns, { factory, name, loop }, { wanted: "hand" });
					return null;
				},
				ctx,
			),
		changeLoop: ({ factory, loop, instruction }, ctx) =>
			change(
				parts,
				factory,
				async (tx) => {
					await loopThere(tx, factory, loop);
					if (instruction !== undefined) tx.update(rows.loops, { factory, loop }, { instruction });
					return null;
				},
				ctx,
			),
	};
}

/** Whoever switches a loop knows of it: what a chat did before asks nothing any more. */
async function noLongerOff(parts: Parts, tx: Tx, factory: FactoryId, loop: string): Promise<void> {
	for (const row of await parts.rows.questionsOf(tx, factory))
		if (row.key === LOOP_OFF && row.name === loop) await takeBack(parts, tx, row);
}

/** Switches loops: `on` says which; one that is as asked already stays as it is. */
export async function switched(
	parts: Parts,
	tx: Tx,
	factory: FactoryId,
	on: (loop: string) => boolean | undefined,
): Promise<null> {
	const { rows } = parts;
	const runs = await rows.loopRunsOf(tx, factory);
	const loops = await rows.loopsOf(tx, factory);
	for (const { loop, on: before } of loops) {
		const now = on(loop);
		if (now === undefined) continue;
		await noLongerOff(parts, tx, factory, loop);
		if (now === before) continue;
		tx.update(rows.loops, { factory, loop }, { on: now });
		const nextRunAt = now ? epochNow() : NO_TIME;
		for (const { name } of runs.filter((run) => run.loop === loop))
			tx.update(rows.loopRuns, { factory, name, loop }, { nextRunAt, failures: 0 });
	}
	// Nothing waits for GitHub any more. Switched on again, it is asked anew, also of who had answered. A query wouldn't see
	// yet what was written just now.
	if (!loops.some(({ loop, on: before }) => on(loop) ?? before)) await forgetSignIn(parts, tx, factory);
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
			if ((await tx.get(parts.rows.repositories, at)) === undefined) throw refused("notListed", repository);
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
		changeRepository: ({ factory, repository, ...changed }, ctx) =>
			onListed(parts, { factory, repository }, (tx, at) => tx.update(rows.repositories, at, changed), ctx),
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
			change(parts, factory, (tx, row) => addedTo(parts, tx, row, { repository, folder }), ctx),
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
					const ticket = await writeTicket(parts, tx, {
						factory,
						by,
						chosen,
						title: written.title,
						text: written.text,
					});
					const repositories = chosen.map(({ repository }) => repository);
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
	if (listed.some(({ name }) => name === repository.toLowerCase())) throw refused("elsewhere");
	const [owner = "", short = ""] = repository.split("/");
	const taken = listed.some((each) => each.factory === factory && each.name.endsWith(`/${short.toLowerCase()}`));
	return taken ? `${owner}-${short}` : "";
}
