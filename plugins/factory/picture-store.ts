// Keeps the pictures of changes in a table of their own, so that a list of work never reads them. Their content is text
// (base64): a table holds no bytes.

import {
	and,
	EpochMs,
	epochOf,
	eq,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	str,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { messages } from "./messages.ts";
import { PictureStore } from "./picture-store.server.ts";
import { PICTURE_BYTES_MAX, type PictureId, pictureKind, SEEN_MAX } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";

export const Pictures = factoryPlugin.table("pictures", {
	version: 1,
	columns: {
		factory: FactoryId,
		picture: str<PictureId>(),
		/** `owner/name` in lower case, as in every table. */
		name: str(),
		/** The piece of work it belongs to. */
		key: str(),
		mime: str(),
		content: str(),
		keptAt: EpochMs,
	},
	key: ["factory", "picture"],
	indexes: { work: ["factory", "name", "key"] },
});

/** Serves `PictureStore` on `facet`. */
export function servePictureStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(PictureStore, (_params, self) => {
		const pictures = self.table(Pictures);
		/** Deletes the pictures of one piece of work. */
		const drop = (tx: Tx, { factory, repository, key }: Work) =>
			tx.deleteWhere(pictures, (row) =>
				and(eq(row.factory, factory), eq(row.name, repository.toLowerCase()), eq(row.key, key)),
			);
		return {
			keep: async ({ seen, ...work }, ctx) => {
				if (seen.length > SEEN_MAX) throw notTaken();
				const kept = seen.map(({ before, after, ...page }) => ({
					...page,
					before: before === null ? null : pictureRow(before),
					after: pictureRow(after),
				}));
				return self.tx(async (tx) => {
					drop(tx, work);
					const keptAt = epochOf(Date.now());
					const put = ({ picture, ...row }: PictureRow) => {
						const { factory, repository, key } = work;
						tx.put(pictures, { factory, name: repository.toLowerCase(), key, picture, ...row, keptAt });
						return picture;
					};
					return kept.map(({ before, after, ...page }) => ({
						...page,
						before: before === null ? null : put(before),
						after: put(after),
					}));
				}, ctx);
			},
			picture: ({ factory, picture }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(pictures, { factory, picture });
					return row === undefined ? null : { mime: row.mime, content: Buffer.from(row.content, "base64") };
				}, ctx),
			forget: (work, ctx) =>
				self.tx(async (tx) => {
					drop(tx, work);
					return null;
				}, ctx),
			forgetAll: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(pictures, (row) => eq(row.factory, factory));
					return null;
				}, ctx),
		};
	});
}

type Work = { readonly factory: FactoryId; readonly repository: string; readonly key: string };

type PictureRow = { readonly picture: PictureId; readonly mime: string; readonly content: string };

/** `content` as it is kept; refused when it is no picture of a kind that is taken, or too large. */
function pictureRow(content: Uint8Array): PictureRow {
	const mime = pictureKind(content);
	if (mime === undefined || content.byteLength > PICTURE_BYTES_MAX) throw notTaken();
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: a new id is made here and nowhere else
	const picture = uuidv7() as PictureId;
	return { picture, mime, content: Buffer.from(content).toString("base64") };
}

function notTaken() {
	return invalid("args", "souliane.factory: at most 24 pages, each a PNG, JPEG or WebP of at most 3 MB", {
		message: messages.message("noPicture"),
	});
}
