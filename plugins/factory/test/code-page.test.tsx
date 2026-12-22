// The settings compared with what is shipped, saved as files and read from them, on the page.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor, within } from "@testing-library/dom";
import { codeOf } from "../code.ts";
import { filesOf } from "../code-files.ts";
import { SHIPPED, SHIPPED_MINUTES } from "../shipped.ts";
import { unzipped, zipped } from "../zip.ts";
import { type Shown, type State, shown, state, VIEWER } from "./page-kit.tsx";
import { loops, ownLoop, repository, SETTINGS } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** A factory as shipped, but for `over`. */
function shipped(over: Partial<State> = {}): State {
	return state({
		settings: { ...SETTINGS, ...SHIPPED },
		loops: loops().map((loop) => ({ ...loop, everyMinutes: SHIPPED_MINUTES })),
		...over,
	});
}

async function open(now: State, options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { ...options, part: "settings" });
	await on.page.screen.findByText("Agents at once");
	return on;
}

const button = (name: string | RegExp) => on!.page.screen.findByRole("button", { name });
const press = async (name: string | RegExp) => on!.page.user.click(await button(name));
const chosen = (...files: readonly File[]) =>
	on!.page.user.upload(
		on!.page.screen.getByLabelText<HTMLInputElement>("Choose the archive, or factory.json with its texts"),
		[...files],
	);
const planned = () => document.querySelector<HTMLElement>("[data-factory-planned]")!;

describe("what differs from what is shipped", () => {
	it("says nothing where nothing does", async () => {
		const { page } = await open(shipped());
		assert.equal(page.screen.queryByText(/as shipped/), null);
		assert.equal(page.screen.queryByText(/Shipped:/), null);
	});

	it("is one line, with each thing's shipped value and a way back behind it", async () => {
		const own = shipped().loops.map((loop) =>
			loop.loop === "ship" ? { ...loop, instruction: "Be quick.", shipped: false } : loop,
		);
		const { page, sent } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, agents: 4 }, loops: own }));
		await page.screen.findByText("Together, over all your repositories. Shipped: 2.");
		await press(/^2 things aren't as shipped/);
		await page.screen.findByText("Now: 4. Shipped: 2.");
		await press("Back to shipped: Agents at once");
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { agents: 2 }]]));
		await press("Show the lines: Shipping: Instruction");
		await page.screen.findByText("Be quick.");
		await press("Back to shipped: Shipping: Instruction");
		await page.screen.findByText("Your own text is gone then.");
		await press("Back to shipped");
		await waitFor(() => assert.deepEqual(sent()[1], ["changeLoop", { loop: "ship", instruction: null }]));
	});

	it("is seen by a reader, who can take nothing back", async () => {
		const { page } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, tries: 5 } }), { ticks: VIEWER });
		await press(/^1 thing isn't as shipped/);
		await page.screen.findByText("Now: 5. Shipped: 2.");
		assert.equal(page.screen.queryByRole("button", { name: /^Back to shipped/ }), null);
		assert.equal(page.screen.queryByText("As files"), null);
	});
});

describe("a factory as files", () => {
	it("is saved, with repositories and private words only when a person says so", async () => {
		const settings = { ...SETTINGS, ...SHIPPED, privateWords: ["Initech"] };
		const { page } = await open(shipped({ settings, ownLoops: [ownLoop({ instruction: "Read about Initech." })] }));
		await press(/^Save as files/);
		await page.screen.findByText("Private words stand in your own texts and go in as they are: Initech.");
		const saved = async () => {
			const link = page.screen.getByRole<HTMLAnchorElement>("link", { name: "Save" });
			const bytes = Uint8Array.from(atob(link.href.split(",")[1]!), (char) => char.charCodeAt(0));
			const [factory] = (await unzipped(bytes))!;
			return JSON.parse(factory!.text) as { settings: object; repositories?: string[] };
		};
		const sparing = await saved();
		assert.ok(!("repositories" in sparing) && !("privateWords" in sparing.settings));
		await page.user.click(page.screen.getByRole("checkbox", { name: "With the names of the repositories" }));
		await page.user.click(page.screen.getByRole("checkbox", { name: "With the private words" }));
		const whole = await saved();
		assert.deepEqual(whole.repositories, ["acme/shop"]);
		assert.ok("privateWords" in whole.settings);
	});

	it("is read in: what would change shows first, then each change is made", async () => {
		const { page, sent } = await open(shipped());
		const from = shipped({
			settings: { ...SETTINGS, ...SHIPPED, merge: "by-itself" },
			ownLoops: [ownLoop({ when: { kind: "every", minutes: 60 } })],
			repositories: [repository("acme/shop"), repository("acme/search")],
		});
		await chosen(new File([zipped(filesOf(codeOf(from)))], "factory.zip"));
		await page.screen.findByText("Ask me → Merge by itself");
		await page.screen.findByText("The loop Press review: loops of your own aren't in this version.");
		await within(planned()).findByText("New repository: acme/search");
		assert.deepEqual(sent(), []);
		await press("Make these 2 changes");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeSettings", { merge: "by-itself" }],
				["addRepository", { repository: "acme/search" }],
			]),
		);
	});

	it("says that nothing would change where all it brings is a loop of one's own", async () => {
		const { page } = await open(shipped());
		await chosen(new File([zipped(filesOf(codeOf(shipped({ ownLoops: [ownLoop()] }))))], "factory.zip"));
		await page.screen.findByText("Nothing would change.");
		assert.equal(page.screen.queryByRole("button", { name: /^Make/ }), null);
	});

	it("goes on after a change that is refused, and says why", async () => {
		const refuse = ({ method }: { method: string }) => method === "changeSettings";
		const { sent } = await open(shipped(), { refuse });
		const settings = { ...SETTINGS, ...SHIPPED, agents: 5 };
		const from = shipped({ settings, repositories: [repository("acme/search")] });
		await chosen(new File([zipped(filesOf(codeOf(from)))], "factory.zip"));
		await press("Make these 2 changes");
		await within(planned()).findByText("refused");
		assert.deepEqual(
			sent().map(([method]) => method),
			["changeSettings", "addRepository"],
		);
	});

	it("names what is wrong in it, by file and line", async () => {
		const { page } = await open(shipped());
		const factory = '{\n"format": "souliane.factory",\n"version": 1,\n"settings": { "agents": 50, "tries": 3 }\n}';
		await chosen(new File([factory], "factory.json"));
		await page.screen.findByText("factory.json, line 4, settings.agents: write a whole number from 1 to 10.");
		await within(planned()).findByText("Tries");
	});

	it("that isn't one changes nothing and says so", async () => {
		const { page } = await open(shipped());
		await chosen(new File(["{\n}}"], "factory.json"));
		await page.screen.findByText("factory.json isn't valid JSON: look at line 2.");
		await chosen(new File(["nothing"], "factory.zip"));
		await page.screen.findByText("This archive can't be opened.");
		assert.equal(planned(), null);
	});
});
