// The pictures a review took of what a change shows: read from its folder when it hands in its report, while its agent can
// still repair what is wrong with one. So the card that asks about the merge has them. They go with their piece of work.

import {
	type Context,
	type Ctx,
	isChordError,
	type PiRoamPrincipal,
	reportError,
	type SessionId,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { isPlainPath } from "./engine/pictures.ts";
import type { HandedIn } from "./engine/reports.ts";
import { machineOf, wordsOf } from "./engine-call.ts";
import { insideFolder, refused } from "./inside-folder.ts";
import { ForgetPictures } from "./jobs.ts";
import { PictureStore } from "./picture-store.server.ts";
import { PICTURE_BYTES_MAX, pictureKind, type Seen } from "./pictures.ts";
import type { At, Parts } from "./store-parts.ts";

type Own = Ctx<PiRoamPrincipal>;
type Looks = NonNullable<HandedIn["review"]["seen"]>;
type Work = At & { readonly key: string };
type Env = Pick<ExecutionEnv, "canonicalPath" | "fileInfo" | "readBinaryFile">;

/**
 * Keeps what the review in `session` saw, in place of what an earlier one did. Answers what is wrong with one of the
 * pictures, for its agent to repair; `null`: nothing. What is no fault of the agent's shows on the repository: a review
 * stands without its pictures, too.
 */
export function keepPictures(parts: Parts, session: SessionId, looks: Looks, context: Context): Promise<string | null> {
	return parts.reach.host().root((ctx) => keep(parts, session, looks, ctx), context);
}

async function keep(parts: Parts, session: SessionId, looks: Looks, ctx: Own): Promise<string | null> {
	const found = await parts.tx((tx) => workOf(parts, tx, session), ctx);
	if (found === undefined || (looks.length === 0 && !found.hasSome)) return null;
	const { row, factory } = found;
	const work = { factory: row.factory, name: row.name, key: row.key };
	try {
		const machine = await machineOf(parts.reach, factory, ctx);
		if (machine === undefined) throw new Error("The machine in the settings can't be reached.");
		const seen = await readLooks(machine.env, row.folder, looks, ctx);
		const pictures = await ctx.get(PictureStore, {});
		const kept = await pictures.keep({ ...ofStore(work), seen }, ctx);
		if (!(await parts.tx((tx) => noted(parts, tx, work, kept), ctx))) await pictures.forget(ofStore(work), ctx);
		return null;
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		if (isChordError(error) && error.code === "invalid") return error.message;
		reportError("souliane.factory: the pictures of a review could not be kept", error, ctx);
		await parts.tx((tx) => warn(parts, tx, work, wordsOf(error)), ctx);
		return null;
	}
}

/** The piece of work that `session` reviews now. */
async function workOf({ rows }: Parts, tx: Tx, session: SessionId) {
	const row = (await rows.runsOf(tx, session)).find(({ status }) => status === "working");
	if (row === undefined) return undefined;
	const factory = await tx.get(rows.factories, { factory: row.factory });
	const item = await tx.get(rows.items, { factory: row.factory, name: row.name, key: row.key });
	return factory === undefined || item === undefined
		? undefined
		: { row, factory, hasSome: (item.seen ?? []).length > 0 };
}

type Pictured = Omit<Seen, "before" | "after"> & { readonly before: Uint8Array | null; readonly after: Uint8Array };

async function readLooks(env: Env, folder: string, looks: Looks, ctx: Own): Promise<Pictured[]> {
	const seen: Pictured[] = [];
	for (const { before, after, ...page } of looks)
		seen.push({
			...page,
			before: before === undefined ? null : await readPicture(env, folder, before, ctx),
			after: await readPicture(env, folder, after, ctx),
		});
	return seen;
}

/** Its size is asked for first: a whole disk could stand there. */
async function readPicture(env: Env, folder: string, path: string, ctx: Own): Promise<Uint8Array> {
	// GitHub takes no other: the address stands in a text.
	if (!isPlainPath(path))
		throw refused(`“${path}” has to be a plain path in your folder: letters, digits, . _ - and /.`);
	const real = await insideFolder(env, folder, path, ctx);
	const info = await env.fileInfo(real, ctx);
	if (!info.ok || info.value.kind !== "file") throw refused(`${path} is no file.`);
	if (info.value.size > PICTURE_BYTES_MAX)
		throw refused(`${path} is larger than 3 MB: take the part that matters, or a JPEG.`);
	const read = await env.readBinaryFile(real, ctx);
	if (!read.ok) throw refused(`${path} can't be read.`);
	if (pictureKind(read.value) === undefined) throw refused(`${path} is no PNG, JPEG or WebP.`);
	return read.value;
}

/** Whether the piece of work is still there to have them. */
async function noted(parts: Parts, tx: Tx, work: Work, seen: readonly Seen[]): Promise<boolean> {
	const item = await tx.get(parts.rows.items, work);
	if (item === undefined) return false;
	await warn(parts, tx, work, undefined);
	tx.update(parts.rows.items, work, { seen: seen.map((each) => ({ ...each })) });
	return true;
}

/** Says on the repository why the pictures are missing, or (`undefined`) no longer. */
async function warn({ rows }: Parts, tx: Tx, { factory, name, key }: Work, why: string | undefined): Promise<void> {
	const repository = await tx.get(rows.repositories, { factory, name });
	if (repository === undefined) return;
	const mark = `pictures ${key}`;
	const { [mark]: before, ...others } = repository.warnings;
	if (why === undefined && before === undefined) return;
	const item = await tx.get(rows.items, { factory, name, key });
	const text = `#${item?.item.number}: the pictures of its review can't be shown here: ${why}`;
	const warnings = why === undefined ? others : { ...others, [mark]: [{ text }] };
	tx.update(rows.repositories, { factory, name }, { warnings });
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
