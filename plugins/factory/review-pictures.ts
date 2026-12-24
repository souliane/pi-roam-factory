// The pictures a review took of what a change shows: read from its folder when it hands in its report, while its agent can
// still repair what is wrong with one. So the card that asks about the merge has them. They go with their piece of work.

import {
	type Context,
	type Ctx,
	invalid,
	isChordError,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	type Static,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { isPlainPath } from "./engine/pictures.ts";
import type { HandedIn } from "./engine/reports.ts";
import { machineOf, wordsOf } from "./engine-call.ts";
import { type Folder, fileIn } from "./inside-folder.ts";
import { ForgetPictures } from "./jobs.ts";
import { faultsIn } from "./page-check.ts";
import { PictureStore } from "./picture-store.server.ts";
import { PICTURE_BYTES_MAX, pictureKind, type Seen } from "./pictures.ts";
import type { NewFaults } from "./reports.ts";
import { sayOn } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import { stored } from "./stored-values.ts";

type Own = Ctx<PiRoamPrincipal>;
type Looks = NonNullable<HandedIn["review"]["seen"]>;
type Work = At & { readonly key: string };

type Seeing = { readonly wrong: string | null; readonly faults: Static<typeof NewFaults> };

/**
 * Keeps the pictures of what the review in `session` saw, in place of an earlier one's, and answers what its pages have
 * that they didn't have before. `wrong`: what its agent can still repair. What is no fault of the agent's shows on the
 * repository: a review stands without all that, too.
 */
export function lookedAt(parts: Parts, session: SessionId, looks: Looks, context: Context): Promise<Seeing> {
	return parts.reach.host().root((ctx) => keep(parts, session, looks, ctx), context);
}

async function keep(parts: Parts, session: SessionId, looks: Looks, ctx: Own): Promise<Seeing> {
	const found = await parts.tx((tx) => workOf(parts, tx, session), ctx);
	if (found === undefined || (looks.length === 0 && !found.hasSome)) return { wrong: null, faults: [] };
	const { work, factory, path } = found;
	try {
		const machine = await machineOf(parts.reach, factory, ctx);
		if (machine === undefined) throw new Error("The machine in the settings can't be reached.");
		const folder = { env: machine.env, path };
		const faults = await faultsIn(folder, looks, ctx);
		const seen = await readLooks(folder, looks, ctx);
		const pictures = await ctx.get(PictureStore, {});
		const kept = await pictures.keep({ ...ofStore(work), seen }, ctx);
		if (!(await parts.tx((tx) => noted(parts, tx, work, kept), ctx))) await pictures.forget(ofStore(work), ctx);
		return { wrong: null, faults };
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		if (isChordError(error) && error.code === "invalid") return { wrong: error.message, faults: [] };
		reportError("souliane.factory: what a review saw could not be kept", error, ctx);
		await parts.tx((tx) => warn(parts, tx, work, wordsOf(error)), ctx);
		return { wrong: null, faults: [] };
	}
}

/** The piece of work that `session` reviews now, and the folder of that. */
async function workOf({ rows }: Parts, tx: Tx, session: SessionId) {
	const row = (await rows.runsOf(tx, session)).find(({ status }) => status === "working");
	if (row === undefined) return undefined;
	const work = { factory: row.factory, name: row.name, key: row.key };
	const factory = await tx.get(rows.factories, { factory: row.factory });
	const item = await tx.get(rows.items, work);
	if (factory === undefined || item === undefined) return undefined;
	return { work, factory, path: row.folder, hasSome: (item.seen ?? []).length > 0 };
}

type Pictured = Omit<Seen, "before" | "after"> & { readonly before: Uint8Array | null; readonly after: Uint8Array };

async function readLooks(folder: Folder, looks: Looks, ctx: Own): Promise<Pictured[]> {
	const seen: Pictured[] = [];
	for (const { before, after, checked: _, ...page } of looks)
		seen.push({
			...page,
			before: before === undefined ? null : await readPicture(folder, before, ctx),
			after: await readPicture(folder, after, ctx),
		});
	return seen;
}

async function readPicture(folder: Folder, path: string, ctx: Own): Promise<Uint8Array> {
	// GitHub takes no other: the address stands in a text.
	if (!isPlainPath(path))
		throw invalid("args", `“${path}” has to be a plain path in your folder: letters, digits, . _ - and /.`);
	const tooLarge = "3 MB: take the part that matters, or a JPEG.";
	const picture = await fileIn(folder, path, { most: PICTURE_BYTES_MAX, tooLarge }, ctx);
	if (pictureKind(picture) === undefined) throw invalid("args", `${path} is no PNG, JPEG or WebP.`);
	return picture;
}

/** Whether the piece of work is still there to have them. */
async function noted(parts: Parts, tx: Tx, work: Work, seen: readonly Seen[]): Promise<boolean> {
	const item = await tx.get(parts.rows.items, work);
	if (item === undefined) return false;
	await warn(parts, tx, work, undefined);
	tx.update(parts.rows.items, work, { seen: stored(seen) });
	return true;
}

/** Says on the repository why the pictures are missing, or (`undefined`) no longer. */
async function warn(parts: Parts, tx: Tx, work: Work, why: string | undefined): Promise<void> {
	const number = (await tx.get(parts.rows.items, work))?.item.number;
	const text = why && `#${number}: the pictures of its review can't be shown here: ${why}`;
	await sayOn(parts, tx, work, `pictures ${work.key}`, text);
}

/** The job that deletes the pictures of a piece of work that left the Board. */
export function forgetPicturesJob(parts: Parts) {
	return parts.self.job(ForgetPictures, {
		run: async (work, ctx) => {
			await (await ctx.get(PictureStore, {})).forget(ofStore(work), ctx);
			return {};
		},
		finish: (outcome, tx) => warn(parts, tx, outcome.args, undefined),
	});
}

function ofStore({ factory, name, key }: Work) {
	return { factory, repository: name, key };
}
