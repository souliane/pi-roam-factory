// The pictures of a change: what a page looked like before and after, as the reviewer saw it. Data only: their shapes and
// their limits.

import { arr, type Brand, bytes, int, method, nul, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";

/** A kept picture's id. */
export type PictureId = Brand<string, "souliane.factory.picture">;
export const PictureId = str<PictureId>({ min: 1, max: 100 });

/** How many views of pages one change may show (a page has two widths), and how large each picture may be. */
export const SEEN_MAX = 24;
export const PICTURE_BYTES_MAX = 3 * 1024 * 1024;

/** One page as the change leaves it, and as it was. */
export const Seen = obj({
	/** The page's address or name. */
	page: str({ min: 1, max: 300 }),
	/** What to look at, one plain sentence. */
	what: str({ max: 500 }),
	/** How wide the window was, in pixels. */
	width: int({ min: 1, max: 10_000 }),
	/** `null`: the page is new. */
	before: union([PictureId, nul()]),
	after: PictureId,
});

/** One page before and after (see `Seen`). */
export type Seen = Static<typeof Seen>;

/** What a change shows, page by page. */
export const SeenPages = arr(Seen, { max: SEEN_MAX });

/** The method that hands a kept picture over. */
export const pictureMethods = {
	/** One picture of what a change looks like, by its id in `WorkItem.seen`. */
	picture: method(obj({ picture: PictureId }), obj({ mime: str(), content: bytes() })),
};

/** The kinds of picture taken, each by the bytes it starts with; a file's name is never believed. */
const KINDS = [
	{ mime: "image/png", at: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
	{ mime: "image/jpeg", at: 0, bytes: [0xff, 0xd8, 0xff] },
	{ mime: "image/webp", at: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
] as const;

/** What kind of picture `content` is, `undefined`: none that is taken. */
export function pictureKind(content: Uint8Array): (typeof KINDS)[number]["mime"] | undefined {
	return KINDS.find(({ at, bytes }) => bytes.every((byte, index) => content[at + index] === byte))?.mime;
}
