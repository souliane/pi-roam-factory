// The script a reviewer runs in a page: made of axe-core as npm brought it, and what it finds in a real Chromium. The
// second part runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { BROWSER_SKIP, Browser, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type Looked, newFaults } from "../engine/page-faults.ts";
import { PAGE_SCRIPT } from "../engine/page-script.generated.ts";
import { axeText, pageScriptModule } from "../page-script.ts";
import "../../shared/test/on-disk.ts";

describe("the script for the pages", () => {
	it("is the one its sources make, with axe-core unchanged and its licence beside it", async () => {
		const url = `data:text/javascript,${encodeURIComponent((await pageScriptModule()).replace(/^\/\/.*$/gm, ""))}`;
		assert.equal((await import(url)).PAGE_SCRIPT === PAGE_SCRIPT, true, "npm run page-script makes it anew");
		assert.ok(PAGE_SCRIPT.includes(await axeText()));
		for (const [ours, theirs] of [
			["LICENSE.txt", "LICENSE"],
			["LICENSE-3RD-PARTY.txt", "LICENSE-3RD-PARTY.txt"],
		] as const) {
			const packaged = await readFile(new URL(theirs, import.meta.resolve("axe-core/axe.min.js")), "utf8");
			assert.equal(await readFile(new URL(`../engine/axe-core.${ours}`, import.meta.url), "utf8"), packaged);
		}
	});
});

/** Nothing is wrong with it, though much of it looks so to a careless eye. */
const FINE = `
	<a href="#main" style="position: absolute; left: -9999px">Skip to the basket</a>
	<nav style="position: fixed; left: -300px; width: 280px"><a href="/">Shop</a></nav>
	<main id="main">
		<h1>Your basket</h1>
		<p style="width: 100px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis">A long name of a tea bowl</p>
		<p style="height: 1.2em; line-height: 1.2; overflow: hidden">One line</p>
		<span style="position: absolute; width: 1px; height: 1px; overflow: hidden">Said to a screen reader</span>
		<div tabindex="0" style="overflow-x: auto; white-space: nowrap; width: 300px">
			<button style="width: 250px">Blue</button><button style="width: 250px">Green</button>
		</div>
		<label>Name <input></label><button>To the checkout</button>
	</main>`;

const FAULTS = [
	["sideways", '<div style="width: 600px">Wide</div>'],
	["cut-text", '<p style="width: 60px; overflow: hidden; white-space: nowrap">A long name of a tea bowl</p>'],
	["cut-text", '<p style="width: 60px; height: 20px; overflow: hidden">A long name of a tea bowl</p>'],
	["half-outside", '<div style="overflow: hidden"><button style="margin-left: 350px; width: 90px">Pay</button></div>'],
	["color-contrast", '<p style="color: #bbb">Prices include the tax</p>'],
	["tabindex", '<button tabindex="3">Pay</button>'],
	[
		"scrollable-region-focusable",
		'<div style="height: 20px; overflow-y: scroll"><p style="height: 200px">Terms</p></div>',
	],
	["nested-interactive", '<button>Pay <a href="/how">how?</a></button>'],
	["button-name", "<button></button>"],
	["link-name", '<a href="/basket"></a>'],
	["label", "<input>"],
] as const;

describe("a page in a browser", { skip: BROWSER_SKIP }, () => {
	let browser: Browser;
	before(async () => {
		browser = await Browser.start();
		await browser.size(PHONE);
	});
	after(() => browser?.close());

	const lookAt = async (body: string): Promise<Looked> => {
		const page = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Basket</title>
			<body style="background: #fff; color: #222; overflow-wrap: anywhere">${body}</body></html>`;
		await browser.open(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`);
		return JSON.parse(await browser.evaluate<string>(PAGE_SCRIPT));
	};
	const newOn = async (body: string) =>
		newFaults({ page: "/", width: 390 }, await lookAt("<p>Nothing</p>"), await lookAt(body)).map(({ rule }) => rule);

	it("has no fault for what is so on purpose", async () => {
		assert.deepEqual(await newOn(FINE), []);
	});

	for (const [rule, body] of FAULTS)
		it(`shows ${rule}: ${body}`, async () => {
			assert.deepEqual(await newOn(FINE + body), [rule]);
		});

	it("isn't judged by what is only there while it loads", async () => {
		const passing = '<p id="p" style="color: #bbb">Loading</p><script>setTimeout(() => p.remove(), 1500)</script>';
		const { rounds } = await lookAt(passing);
		assert.deepEqual(
			rounds.map(({ length }) => length),
			[1, 0],
		);
		assert.deepEqual(await newOn(passing), []);
	});

	it("is looked at though a field of a form is called id", async () => {
		assert.deepEqual(await newOn('<form class="pay now"><input type="hidden" name="id"><input name="code"></form>'), [
			"label",
		]);
	});

	it("is looked at though a font never comes", { timeout: 30_000 }, async () => {
		const page = `<!doctype html><title>Tea</title><style>@font-face { font-family: Slow; src: url(/slow.woff2) }</style>
			<p style="font-family: Slow">Tea</p><input>`;
		const shop = createServer(({ url }, response) => {
			if (url === "/") response.setHeader("content-type", "text/html").end(page);
		}).listen(0, "127.0.0.1");
		await once(shop, "listening");
		try {
			await browser.open(`http://127.0.0.1:${(shop.address() as AddressInfo).port}/`);
			assert.equal(await browser.evaluate("document.fonts.status"), "loading");
			const { rounds }: Looked = JSON.parse(await browser.evaluate<string>(PAGE_SCRIPT));
			assert.deepEqual(
				rounds[1]!.map(({ rule }) => rule),
				["label"],
			);
		} finally {
			shop.closeAllConnections();
			shop.close();
		}
	});

	it("keeps an axe and a loader of modules of its own", async () => {
		const own = "<script>axe = 'mine'; define = () => { throw 1 }; define.amd = {}</script><input>";
		assert.deepEqual(await newOn(own), ["label"]);
		assert.equal(await browser.evaluate("window.axe"), "mine");
	});
});
