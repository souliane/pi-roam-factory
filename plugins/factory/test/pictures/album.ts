// Where the walk's pictures go. `FACTORY_PICTURES=make` puts them into `docs/pictures`; `=check` holds each against the
// one there and keeps those that differ by more than a little in `docs/pictures-new`; without it the walk only looks.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser } from "@earendil-works/pi-roam/v1/testing";

const DOCS = fileURLToPath(new URL("../../../../docs/", import.meta.url));

/** How far a colour may be off (of 255), and how much of a picture: fonts are drawn a little differently elsewhere. */
const COLOUR = 48;
const SHARE = 0.01;

export class Album {
	readonly #how = process.env.FACTORY_PICTURES;
	readonly #browser: Browser;
	readonly #differ: string[] = [];

	constructor(browser: Browser) {
		this.#browser = browser;
	}

	/** Puts `content` in as `name`, or holds it against the one that is there. */
	async add(name: string, content: Buffer): Promise<void> {
		const there = join(DOCS, "pictures", name);
		if (this.#how === "make") return keep(there, content);
		if (this.#how !== "check") return;
		if (existsSync(there) && (await this.#same(await readFile(there), content))) return;
		this.#differ.push(name);
		await keep(join(DOCS, "pictures-new", name), content);
	}

	/** The pictures that aren't what the pages look like now; the new ones are in `docs/pictures-new`. */
	get differing(): readonly string[] {
		return this.#differ;
	}

	/** Whether two pictures look the same but for a little, as the browser draws them. */
	#same(one: Buffer, other: Buffer): Promise<boolean> {
		if (one.equals(other)) return Promise.resolve(true);
		const sources = [one, other].map((each) => each.toString("base64"));
		return this.#browser.evaluate<boolean>(`(async () => {
			const [one, other] = await Promise.all(${JSON.stringify(sources)}.map(async (source) => {
				const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
				const image = await createImageBitmap(new Blob([bytes]));
				const paper = new OffscreenCanvas(image.width, image.height).getContext("2d");
				paper.drawImage(image, 0, 0);
				return paper.getImageData(0, 0, image.width, image.height);
			}));
			if (one.width !== other.width || one.height !== other.height) return false;
			let off = 0;
			for (let at = 0; at < one.data.length; at += 4)
				if ([0, 1, 2].some((part) => Math.abs(one.data[at + part] - other.data[at + part]) > ${COLOUR})) off++;
			return off <= one.width * one.height * ${SHARE};
		})()`);
	}
}

async function keep(path: string, content: Buffer): Promise<void> {
	await mkdir(join(path, ".."), { recursive: true });
	await writeFile(path, content);
}
