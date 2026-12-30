// Another machine or folder for a factory, asked for by a chat: found by the name Pi shows, and looked at there before a
// person is asked and once more at their yes. Its agents start in the new place, so nothing may be under way in the old one.

import { type Ctx, type PiRoamPrincipal, ThingsList, type Tx, until, Workspace } from "@earendil-works/pi-roam/v1";
import { Machine, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import { placedLocation } from "@earendil-works/pi-roam/v1/server/environments";
import { isClosed } from "../shared/fence/close.ts";
import type { FactoryId } from "./contract.ts";
import { onOneLine } from "./engine/marks.ts";
import { askEngine, wordsOf } from "./engine-call.ts";
import type { Asking, At, Shown, Want } from "./more.ts";
import { namesOf } from "./question-run.ts";
import { notAsked } from "./refused.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine } from "./tables.ts";
import { ended } from "./work-job.ts";

type Own = Ctx<PiRoamPrincipal>;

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
	const workspace = await lookingFrom(line, ctx);
	const { list } = await ctx.get(ThingsList, { workspace, kind: Machine.name, from: "" });
	const { rows } = await until(list, () => true, ctx);
	const [found, ...more] = rows.filter(({ name }) => name === machine);
	if (found === undefined || more.length > 0)
		throw notAsked(`Not one machine of that name. There are: ${rows.map(({ name }) => `“${name}”`).join(", ")}.`);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: a thing of the kind machine
	const place = { machine: found.thing as MachineId, folder };
	const location = await placedLocation(workspace, place, ctx).catch((error: unknown) => {
		if (!wordsOf(error).includes("ENOENT")) throw error;
		throw notAsked(`There is no folder ${folder} on “${machine}”. Make it first, or name another one.`);
	});
	return { location, person };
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
	if (former?.machine === location.machine && former.folder === location.folder)
		throw notAsked("It works there already.");
	await nothingIsUnderWay(at, ctx);
	const there = { ...line, ...moved, workspace: await lookingFrom(line, ctx) };
	const said = await askEngine(parts.reach, there, (use, run) => use.repositories(run), ctx);
	if (said.kind === "failed") throw notAsked(`The new machine isn't ready: ${said.text}`);
	const known = new Set(said.answer.repositories.map(({ repository }) => repository.toLowerCase()));
	const missing = names.filter((name) => !known.has(name.toLowerCase()));
	if (missing.length > 0) throw notAsked(`The sign-in to GitHub there can't write to ${missing.join(", ")}.`);

	const [now, before] = [await namesOf(there, ctx), await namesOf(line, ctx)];
	const text = [
		`Shall ${where} work on “${onOneLine(now.machine)}” in ${onOneLine(location.folder)} from now on?`,
		former === null ? "" : `Until now: “${onOneLine(before.machine)}”, ${onOneLine(former.folder)}.`,
		"Its clones and setups make themselves anew there. The old folder stays as it is, nobody clears it. Loops of your " +
			"own stay where they are.",
	];
	return {
		title: `Work on “${onOneLine(now.machine)}”?`,
		repository: names[0] ?? now.machine,
		all: JSON.stringify([former, names]),
		text: text.filter(Boolean).join("\n\n"),
	};
}

async function nothingIsUnderWay({ parts: { rows, tx }, line, items }: At, ctx: Own): Promise<void> {
	const busy = (await tx((own) => rows.everySession(own), ctx)).filter(
		({ factory, status }) => factory === line.factory && (status === "working" || status === "halting"),
	);
	if (busy.length > 0)
		throw notAsked(
			`At work: ${busy.length}. Switch \`code\` off, leave \`review\` and \`ship\` on until nothing ` +
				"is at work and nothing waits to be sent, then ask again. That belongs to the move: ask the person nothing more for it.",
		);
	const here = items.filter(({ unsent }) => unsent !== null).map(({ key }) => key);
	const those = items.filter(({ state }) => state === "asked-to-merge").map(({ key }) => key);
	const first =
		those.length === 0
			? ""
			: ` The person's answer to the card “Merge?” about ${those.join(", ")} has to come first: tell them.`;
	if (here.length > 0)
		throw notAsked(
			`Finished there and not on GitHub yet: ${here.join(", ")}. Leave \`review\` and \`ship\` on, and ask again once it is sent.${first}`,
		);
}

/** What only waits for a free agent has its folder in the old place: it is given out anew, as if it never had been. */
export async function backIntoTheLine(parts: Parts, tx: Tx, factory: FactoryId): Promise<void> {
	const { rows } = parts;
	for (const row of (await rows.sessionsThat(tx, "waiting")).filter((each) => each.factory === factory)) {
		const its = { factory, name: row.name, key: row.key };
		const line = await tx.get(rows.items, its);
		// The engine counts a try when it hears of the end, and this was none.
		if (line !== undefined) tx.update(rows.items, its, { item: { ...line.item, tries: line.item.tries - 1 } });
		await ended(parts, tx, row, { ended: "failed", problem: "" });
	}
}
