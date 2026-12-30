// Another machine or folder for a factory, asked for by a chat: found by the name Pi shows, and looked at there before a
// person is asked and once more at their yes. Its agents start in the new place, so nothing may be under way in the old one.

import {
	type Ctx,
	epochNow,
	equal,
	type PersonId,
	type PiRoamPrincipal,
	sleep,
	ThingsList,
	type Tx,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { Location, LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { machineAnswer, machineAvailable, placedLocation } from "@earendil-works/pi-roam/v1/server/environments";
import { isClosed } from "../shared/fence/close.ts";
import type { FactoryId } from "./contract.ts";
import { asBeforeItsStart } from "./engine/after.ts";
import { onOneLine } from "./engine/marks.ts";
import { loopOf } from "./engine/shapes.ts";
import { askEngine, wordsOf } from "./engine-call.ts";
import type { Asking, At, Shown, Want } from "./more.ts";
import { namesOf } from "./question-run.ts";
import { notAsked } from "./refused.ts";
import { halt, tellSoon } from "./store-acts.ts";
import { changed } from "./store-changes.ts";
import type { Parts } from "./store-parts.ts";
import { stored } from "./stored-values.ts";
import type { FactoryLine, RepositoryLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;

export const CHANGED = "What the card showed has changed since.";
export const THERE_ALREADY = "It works there already.";
/** Behind the question of each card of a chat's request. What is compared leaves it out: a card from before counts. */
export const STAYS = " If you do nothing, everything stays as it is.";
/** How long a move waits for the looks under way, and between two times. */
const LOOKS_MS = 120_000;
const AGAIN_MS = 250;

/** `wanted` as one thing, its machine and its folder as Pi knows them; throws where it is none, or several. */
export async function wantOf(parts: Parts, { factory, wanted, person }: Asking, ctx: Own): Promise<Want> {
	const { merge, repository, loop, on, machine, folder } = wanted;
	const asked = [merge, repository, loop, machine].filter((each) => each !== undefined);
	if (
		asked.length !== 1 ||
		(loop === undefined) !== (on === undefined) ||
		(machine === undefined) !== (folder === undefined)
	)
		throw notAsked("One thing at a time: `merge`; `repository`; `loop` with `on`; or `machine` with `folder`.");
	if (machine === undefined || folder === undefined) return { ...wanted, person };
	const line = await parts.tx((tx) => tx.get(parts.rows.factories, { factory }), ctx);
	if (line === undefined) throw notAsked("This factory is gone.");
	return { location: await foundPlace(await lookingFrom(line, ctx), { machine, folder, person }, ctx), person };
}

type Named = { readonly machine: string; readonly folder: string; readonly person: PersonId };

/** The machine of that name among those the person may use, and the folder as it spells it. Of others nothing is said. */
async function foundPlace(workspace: WorkspaceId, { machine, folder, person }: Named, ctx: Own): Promise<Location> {
	const { list } = await ctx.get(ThingsList, { workspace, kind: Machine.name, from: "" });
	const { rows } = await until(list, () => true, ctx);
	const things = await ctx.get(Things, {});
	const caller = { kind: "person", person } as const;
	const theirs: { readonly name: string; readonly machine: MachineId }[] = [];
	for (const { name, thing } of rows) {
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: a thing of the kind machine
		const its = thing as MachineId;
		const answer = await machineAnswer(things, workspace, its, caller, ctx);
		if (answer !== undefined && machineAvailable(caller, answer)) theirs.push({ name, machine: its });
	}
	const [found, ...more] = theirs.filter(({ name }) => name === machine);
	if (found === undefined || more.length > 0)
		throw notAsked(
			`Not one machine of that name that this person may use. There are: ${theirs.map(({ name }) => `“${name}”`).join(", ")}.`,
		);
	return folderThere(workspace, { machine: found.machine, folder }, ctx);
}

/** `place` as its machine spells it. */
function folderThere(workspace: WorkspaceId, place: LocationInput, ctx: Own): Promise<Location> {
	return placedLocation(workspace, place, ctx).catch((error: unknown) => {
		if (!wordsOf(error).includes("ENOENT")) throw error;
		throw notAsked(`There is no folder ${place.folder} there. Make it first, or name another one.`);
	});
}

/** A closed place shows only the machine it has: a new one is seen from the place above, and let down once it is used. */
async function lookingFrom({ workspace }: FactoryLine, ctx: Own) {
	if (!(await isClosed(workspace, ctx))) return workspace;
	return (await until((await ctx.get(Workspace, { workspace })).info, () => true, ctx)).parent ?? workspace;
}

/** The card for the move, once nothing is in its way. */
export async function elsewhere(at: At, moved: Required<Pick<Want, "location" | "person">>, ctx: Own): Promise<Shown> {
	const { parts, line, where, names } = at;
	const { location: former } = line;
	const { location } = moved;
	if (former?.machine === location.machine && former.folder === location.folder) throw notAsked(THERE_ALREADY);
	const way = await parts.tx((tx) => inTheWay(parts, tx, line.factory), ctx);
	if (way !== "") throw notAsked(way);
	const there = { ...line, ...moved, workspace: await lookingFrom(line, ctx) };
	await folderThere(there.workspace, location, ctx);
	const said = await askEngine(parts.reach, there, (use, run) => use.repositories(run), ctx);
	if (said.kind === "failed") throw notAsked(`The new machine isn't ready: ${said.text}`);
	const known = new Set(said.answer.repositories.map(({ repository }) => repository.toLowerCase()));
	const missing = names.filter((name) => !known.has(name.toLowerCase()));
	if (missing.length > 0) throw notAsked(`The sign-in to GitHub there can't write to ${missing.join(", ")}.`);

	const [now, before] = [await namesOf(there, ctx), await namesOf(line, ctx)];
	const text = [
		`Shall ${where} work on “${onOneLine(now.machine)}” in ${onOneLine(location.folder)} from now on?${STAYS}`,
		former === null ? "" : `Until now: “${onOneLine(before.machine)}”, ${onOneLine(former.folder)}.`,
		"Its clones and setups make themselves anew there; a repository with a folder of its own keeps that path. The old " +
			"folder stays as it is, nobody clears it. Loops of your own stay where they are.",
	];
	return {
		title: `Work on “${onOneLine(now.machine)}” in ${onOneLine(location.folder)}?`,
		repository: names[0] ?? now.machine,
		all: JSON.stringify([former, names]),
		text: text.filter(Boolean).join("\n\n"),
		make: (then) => moves(parts, { ...moved, factory: line.factory, former, names }, then),
	};
}

type Move = Required<Pick<Want, "location" | "person">> &
	Pick<At, "names"> & { readonly factory: FactoryId; readonly former: Location | null };

/** Moves it as soon as no look runs: the answer of one that began before would be for the old folder. */
async function moves(parts: Parts, move: Move, ctx: Own): Promise<void> {
	const until = epochNow() + LOOKS_MS;
	while (!(await parts.tx((tx) => movedNow(parts, tx, move), ctx))) {
		if (epochNow() > until) throw notAsked("Its loops look at GitHub without a pause. Ask again in a while.");
		await sleep(AGAIN_MS, ctx);
	}
}

/** `false`: a look runs. All else that has to hold is looked at in the write itself: seconds went by since the card. */
async function movedNow(parts: Parts, tx: Tx, { factory, former, names, ...to }: Move): Promise<boolean> {
	const { rows } = parts;
	const line = await tx.get(rows.factories, { factory });
	const listed = namesOnList(await rows.repositoriesOf(tx, factory));
	if (line === undefined || !equal([line.location, listed], [former, names])) throw notAsked(CHANGED);
	const way = await inTheWay(parts, tx, factory);
	if (way !== "") throw notAsked(way);
	if ((await rows.loopRunsOf(tx, factory)).some(({ running }) => running)) return false;
	await changed(parts, tx, line, to);
	await backIntoTheLine(parts, tx, factory);
	return true;
}

/** What lies or happens in the old folder alone, and what to do about it; `""`: nothing. */
async function inTheWay({ rows }: Parts, tx: Tx, factory: FactoryId): Promise<string> {
	const its = (await rows.everySession(tx)).filter((row) => row.factory === factory);
	const busy = its.filter(({ status }) => status === "working" || status === "halting").length;
	if (busy > 0)
		return (
			`At work: ${busy}. Switch \`code\` off, leave \`review\` and \`ship\` on until nothing ` +
			"is at work and nothing waits to be sent, then ask again. That belongs to the move: ask the person nothing more for it."
		);
	const ended = its.filter(({ status }) => status === "ended").map(({ key }) => key);
	if (ended.length > 0)
		return `Just finished there, and not taken over yet: ${ended.join(", ")}. Ask again in a minute; if it stays so, the factory's page says why.`;
	const listed = await rows.repositoriesOf(tx, factory);
	const items = (await Promise.all(listed.map((row) => rows.itemsAt(tx, row)))).flat();
	const here = items.filter(({ item }) => item.unsent !== null);
	if (here.length === 0) return "";
	const held = here.filter(({ item, turn }) => item.state === "stuck" || turn === "hold");
	const theirs = [...items.filter(({ item }) => item.state === "asked-to-merge"), ...held].map(({ key }) => key);
	const first =
		theirs.length === 0
			? ""
			: ` The person comes first with ${theirs.join(", ")}: a card asks them, such as “Merge?”, or they put it on hold. Tell them.`;
	return `Finished there and not on GitHub yet: ${here.map(({ key }) => key).join(", ")}. Leave \`review\` and \`ship\` on, and ask again once it is sent.${first}`;
}

/** What only waits for a free agent has its folder in the old place: it is given out anew, as if it never had been. */
async function backIntoTheLine(parts: Parts, tx: Tx, factory: FactoryId): Promise<void> {
	const { rows } = parts;
	for (const row of (await rows.sessionsThat(tx, "waiting")).filter((each) => each.factory === factory)) {
		const { name, key } = row;
		const line = await tx.get(rows.items, { factory, name, key });
		halt(parts, tx, row);
		if (line !== undefined)
			tx.update(rows.items, { factory, name, key }, { item: stored(asBeforeItsStart(line.item)), waits: "" });
		await tellSoon(parts, tx, { factory, name }, loopOf(row.task));
	}
}

export function namesOnList(listed: readonly RepositoryLine[]): readonly string[] {
	return listed.map(({ repository }) => repository).sort();
}
