// The walk through the factory in a real Chromium that makes every picture of the README and the docs: a small story
// (`pictures/story.ts`), on a phone and a desktop, light and dark. A picture is what falls out of a page that showed what
// it should, without an error and no wider than the screen. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN;
// `pictures/album.ts` says where the pictures go.

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	type Context,
	BACKGROUND_CONTEXT as context,
	type RequestId,
	type ThingId,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, OneThing, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	type OpenedPage,
	openPage,
	type PagePerson,
	PHONE,
	person,
	type TestServer,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { copyPlugins } from "../../shared/test/repository.ts";
import { FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { FactoryQuestion } from "../question.ts";
import { FactoryView } from "../view-route.ts";
import { Album } from "./pictures/album.ts";
import { basket } from "./pictures/basket.ts";
import { changed, chosenModel, modelsPlugin } from "./pictures/models.ts";
import { question, type Scene, SEEN, TICKET, told } from "./pictures/story.ts";

const SCHEMES = ["light", "dark"] as const;
const SIZES = [
	["phone", PHONE],
	["desktop", DESKTOP],
] as const;

/** Ada, who may change everything in the Pi of the pictures. */
async function ada(server: TestServer, ctx: Context): Promise<PagePerson> {
	const pi = await server.host.root(async (root) => (await root.get(Things, {})).pi({}, root), ctx);
	return person(server, { name: "Ada", in: [pi], role: "editor" }, ctx);
}

/** What the status line reads of the machine: the same wherever the pictures are made. */
const MACHINE = [
	["load", 1.4],
	["processors", 8],
	["MemAvailable", 40],
	["MemTotal", 100],
	["diskFree", 59],
	["diskTotal", 100],
];

/** Every plugin of this repository in `folder`, with a factory whose server only tells the story. */
async function toldPlugins(folder: string): Promise<string> {
	const copy = copyPlugins(join(folder, "repository"), ["factory/server.ts", "factory/worker.ts"]);
	const factory = join(copy, "plugins", "factory");
	const server = await readFile(new URL("./pictures/told-server.ts", import.meta.url), "utf8");
	await writeFile(
		join(factory, "server.ts"),
		server.replaceAll('"../../', '"./').replace('"../members', '"./members'),
	);
	await cp(new URL("./members.ts", import.meta.url), join(factory, "members.ts"));
	await changed(join(copy, "plugins", "status", "readings.ts"), {
		"await figuresFrom(machine, ctx)": `new Map(${JSON.stringify(MACHINE)})`,
	});
	return copy;
}

class Walk {
	readonly #page: OpenedPage;
	readonly #folder: string;
	readonly #album: Album;
	#request = "" as RequestId;
	#at = "";
	/** The machine of the clones: one Pi knows, else the settings say that it is gone. */
	#machine = "";
	#model: ModelChoice | null = null;

	constructor(page: OpenedPage, folder: string) {
		this.#page = page;
		this.#folder = folder;
		this.#album = new Album(page.browser);
	}

	/** The factory with its question, and the pictures of the shop that the question shows. */
	async begin(): Promise<void> {
		const { server, as } = this.#page;
		const by = { kind: "person", person: as.person } as const;
		const [home, thing] = await server.host.root(async (ctx): Promise<[WorkspaceId, ThingId]> => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const made = await makeThing(things, FactoryKind, { workspace: pi, name: "Factory", input: {}, by }, ctx);
			const asked = { workspace: pi, input: question(made.thing), why: "", by, key: "merge 48" };
			this.#request = (await raiseAsServer(things, FactoryQuestion, asked, ctx)).request;
			return [pi, made.thing];
		}, context);
		this.#machine = await server.host.root(async (ctx) => {
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			return until(device.thing, (found) => found !== "", ctx);
		}, context);
		this.#model = await chosenModel(this.#page, home);
		this.#at = `/w/${home}/t/${thing}`;
		const { browser } = this.#page;
		await browser.open("about:blank");
		await browser.colorScheme("light");
		for (const { width, before, after } of SEEN) {
			await browser.size(width === PHONE.width ? PHONE : DESKTOP);
			for (const [when, picture] of [
				["before", before],
				["after", after],
			] as const) {
				await browser.evaluate(
					`document.open(), document.write(${JSON.stringify(basket(when))}), document.close()`,
				);
				await browser.screenshot(join(this.#folder, `${picture}.png`));
			}
		}
	}

	async look(size: Viewport, scheme: (typeof SCHEMES)[number]): Promise<void> {
		await this.#page.browser.size(size);
		await this.#page.browser.colorScheme(scheme);
	}

	/** Opens the factory in `scene` at `path` and waits for `shows`. */
	async open(scene: Scene, path: "app" | "settings" | "" | "/-/loops" | "/-/how", shows: string): Promise<void> {
		process.env.FACTORY_TOLD = JSON.stringify(
			told(scene, this.#request, { machine: this.#machine, model: this.#model }),
		);
		const addresses = { app: `/?app=${FactoryApp}`, settings: `${this.#at}/settings` } as const;
		await this.#page.open(
			path === "app" || path === "settings" ? addresses[path] : `${this.#at}${path}?view=${FactoryView}`,
		);
		await this.#page.browser.wait(`document.querySelector(${JSON.stringify(shows)})`);
		await this.#page.browser.settled(shows);
	}

	/** Presses what is named `name`, and waits for `shows`. */
	async press(name: string, shows: string): Promise<void> {
		const { browser } = this.#page;
		await browser.wait(`(() => {
			const name = ${JSON.stringify(name)};
			const found = [...document.querySelectorAll("button, label, [role=menuitem]")].findLast((each) =>
				(each.getAttribute("aria-label") ?? each.textContent).trim() === name);
			document.querySelector("[data-walk]")?.removeAttribute("data-walk");
			found?.setAttribute("data-walk", "");
			return found !== undefined;
		})()`);
		await browser.click("[data-walk]");
		await browser.wait(`document.querySelector(${JSON.stringify(shows)})`);
		await browser.settled(shows);
	}

	/** Writes the ticket, up to the press that starts it. */
	async writeTicket(): Promise<void> {
		const { browser } = this.#page;
		const form = "[data-factory-new-ticket]";
		await this.open("start", "app", "[data-factory-lane]");
		await this.press("Write a ticket", form);
		await browser.type(`${form} input`, TICKET.title);
		await browser.type(`${form} textarea`, TICKET.text);
		await this.press("All (3)", `${form} [role=radio][data-checked]`);
		// A caret that blinks would be in one picture and not in the next.
		await browser.evaluate("document.activeElement?.blur()");
	}

	/** What the screen shows now, once every picture on it is there; nothing on it is wider than the screen. */
	async taken(name: string): Promise<Buffer> {
		const { browser } = this.#page;
		// It comes a moment after the page, once the machine was read and the factory said how it goes.
		await browser.wait(`/Disk.*at work/.test(document.querySelector("[data-status-line]")?.ariaLabel ?? "")`);
		await browser.wait("[...document.images].every((image) => image.complete && image.naturalWidth > 0)");
		// A picture of a change has its frame before it is there, and is there before it is drawn.
		await browser.wait(
			`[...document.querySelectorAll("[data-factory-seen] figure")].every((each) => each.querySelector("img"))`,
		);
		await browser.evaluate(`Promise.all([...document.images].map((image) => image.decode()))
			.then(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn(true)))))`);
		const wider = "document.documentElement.scrollWidth - document.documentElement.clientWidth";
		assert.equal(await browser.evaluate<number>(wider), 0, `${name} fits its width`);
		const path = join(this.#folder, "taken.png");
		await browser.screenshot(path);
		return readFile(path);
	}

	keep(name: string, content: Buffer): Promise<void> {
		return this.#album.add(name, content);
	}

	/** What the browser complained of, and the pictures that aren't what the pages look like now. */
	faults(): readonly string[] {
		return [...this.#page.browser.errors, ...this.#album.differing];
	}
}

/** Each picture by its name, and the way to it. */
const PICTURES: Readonly<Record<string, (walk: Walk) => Promise<unknown>>> = {
	board: (walk) => walk.open("asking", "app", "[data-factory-item]"),
	ticket: (walk) => walk.writeTicket(),
	question: async (walk) => {
		await walk.open("asking", "app", "[data-factory-item]");
		await walk.press(
			"Answer: acme/shop #48",
			"[data-factory-question]:has([data-factory-seen]) > :last-child button:enabled",
		);
	},
	steps: async (walk) => {
		await walk.open("asking", "app", "[data-factory-item]");
		await walk.press("More about acme/emails #17", "[role=menuitem]");
		await walk.press("Its steps: acme/emails #17", "[data-factory-history]");
	},
	loops: (walk) => walk.open("asking", "/-/loops", "[data-factory-loop]"),
	settings: (walk) => walk.open("asking", "settings", "[data-factory-repository]"),
	how: (walk) => walk.open("asking", "/-/how", "[data-factory-step]"),
};

/** Those that a page of the README or the docs shows; the others are only looked at. */
const SHOWN: ReadonlySet<string> = new Set(["board-desktop-light", "question-desktop-light", "settings-desktop-light"]);

/** Where the screen would end in the middle of a sentence. */
const HEIGHTS: Readonly<Record<string, number>> = { "settings-desktop": 944 };

async function still(walk: Walk, scheme: (typeof SCHEMES)[number]): Promise<void> {
	for (const [size, viewport] of SIZES)
		for (const [name, go] of Object.entries(PICTURES)) {
			await walk.look({ ...viewport, height: HEIGHTS[`${name}-${size}`] ?? viewport.height }, scheme);
			await go(walk);
			const picture = await walk.taken(`${name} on a ${size}`);
			const file = `${name}-${size}-${scheme}`;
			if (SHOWN.has(file)) await walk.keep(`${file}.png`, picture);
		}
}

it("tells the web shop's story on a phone and a desktop, light and dark", {
	skip: BROWSER_SKIP,
	timeout: 600_000,
}, async () => {
	const folder = await mkdtemp(join(tmpdir(), "factory-pictures-"));
	process.env.FACTORY_SEEN = folder;
	try {
		const page = await openPage(
			{ plugins: [await toldPlugins(folder), await modelsPlugin(folder)], as: ada, viewport: PHONE },
			context,
		);
		try {
			const walk = new Walk(page, folder);
			await walk.begin();
			for (const scheme of SCHEMES) {
				await still(walk, scheme);
			}
			assert.deepEqual(walk.faults(), [], "pictures: npm run pictures makes them anew");
		} finally {
			await page.close(context);
		}
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
