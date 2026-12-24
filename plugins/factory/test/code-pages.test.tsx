// The settings compared with what is shipped, saved as files and read from them, on the page.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import type { Loop as OwnLoop } from "../../loops/contract.ts";
import { loop as ownLoop } from "../../loops/test/sample.ts";
import { codeOf } from "../code.ts";
import { filesOf } from "../code-files.ts";
import { SHIPPED } from "../shipped.ts";
import type { SkillSet } from "../skill-sync.ts";
import { unzipped, zipped } from "../zip.ts";
import { SONNET, withModels } from "./models-kit.ts";
import { type Shown, type State, shown, state, VIEWER } from "./page-kit.tsx";
import { loops, repository, SETTINGS } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

/** A factory as shipped, but for `over`. */
function shipped(over: Partial<State> = {}): State {
	return state({
		settings: { ...SETTINGS, ...SHIPPED },
		loops: loops(),
		...over,
	});
}

function skillSet(repository: string, commit: string): SkillSet {
	return { repository, commit, looking: false, failure: null, skills: [], newer: null };
}

async function open(now: State, options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { ...options, part: "settings" });
	await on.page.screen.findByText("Delete sessions after");
	if (options.ticks === undefined) await on.page.screen.findByText("As files");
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
	const texts = () =>
		shipped().loops.map((loop) =>
			loop.loop === "ship" ? { ...loop, instruction: "Be quick.", shipped: false } : loop,
		);

	it("says nothing where nothing does", async () => {
		const { page } = await open(shipped());
		assert.ok(page.screen.queryByText("Not as shipped") === null);
	});

	it("is one line that names it, with the lines of the files and one way back behind it", async () => {
		const { page, sent } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, tries: 4 }, loops: texts() }));
		await press(/^Not as shipped.*Settings and Shipping/);
		assert.match(planned().textContent, /factory\.json.*Goes: settings › "tries": 4.*Comes: settings › "tries": 2/);
		assert.match(planned().textContent, /loops\/shipping\.md.*Goes: Be quick\./);
		await page.screen.findByText("This changes: Settings and Shipping. All else stays as it is.");
		await press("Back to shipped");
		await page.screen.findByText(
			"This changes: Settings and Shipping. All else stays as it is. Your own instruction for Shipping goes, too, and can't be brought back.",
		);
		assert.deepEqual(sent(), []);
		await page.user.click(page.screen.getAllByRole("button", { name: "Back to shipped" }).at(-1)!);
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeSettings", { tries: 2 }],
				["changeLoop", { loop: "ship", instruction: null }],
			]),
		);
	});

	it("asks also where no text of one's own is lost, and changes nothing before the yes", async () => {
		const { page, sent } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, chatsHandOver: false } }));
		await press(/^Not as shipped/);
		await press("Back to shipped");
		await page.screen.findByText("Back to shipped?");
		assert.equal(page.screen.getAllByText("This changes: Settings. All else stays as it is.").length, 2);
		assert.ok(page.screen.queryByText(/can't be brought back/) === null);
		assert.deepEqual(sent(), []);
		await page.user.click(page.screen.getAllByRole("button", { name: "Back to shipped" }).at(-1)!);
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { chatsHandOver: true }]]));
	});

	it("is seen by a reader, who can take nothing back", async () => {
		const { page } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, tries: 5 } }), { ticks: VIEWER });
		await press(/^Not as shipped/);
		assert.match(planned().textContent, /"tries": 5.*"tries": 2/);
		assert.ok(page.screen.queryByRole("button", { name: "Back to shipped" }) === null);
		assert.ok(page.screen.queryByText("As files") === null);
	});
});

describe("a factory as files", () => {
	it("is saved, with repositories only when a person says so, and never with the private words", async () => {
		const settings = { ...SETTINGS, ...SHIPPED, privateWords: ["Initech"] };
		const { page } = await open(shipped({ settings }), { own: [ownLoop({ instruction: "Read about Initech." })] });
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
		await page.user.click(
			page.screen.getByRole("checkbox", { name: "With the names of the repositories, and with the skills" }),
		);
		const whole = await saved();
		assert.deepEqual(whole.repositories, ["acme/shop"]);
		assert.ok(!("privateWords" in whole.settings));
	});

	it("is read in: what would change shows first, and merging by itself is asked about", async () => {
		const { page, sent } = await open(shipped(), { own: [] });
		const ownLoops = [ownLoop({ when: { kind: "every", minutes: 60 } })];
		const from = shipped({
			settings: { ...SETTINGS, ...SHIPPED, merge: "by-itself" },
			repositories: [repository("acme/shop"), repository("acme/search")],
		});
		await chosen(new File([zipped(filesOf(codeOf({ ...from, ownLoops })))], "factory.zip"));
		await page.screen.findByText("This changes: Settings, Press review, and acme/search. All else stays as it is.");
		assert.match(planned().textContent, /"merge": "ask".*"merge": "by-itself"/);
		await press("Take them");
		await page.screen.findByText("Let Factory merge by itself?");
		assert.deepEqual(sent(), []);
		await page.user.click(page.screen.getAllByRole("button", { name: "Take them" }).at(-1)!);
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeSettings", { merge: "by-itself" }],
				[
					"addLoop",
					{
						name: "Press review",
						on: true,
						when: { kind: "every", minutes: 60 },
						model: null,
						instruction: "Read the news about web shops.",
					},
				],
				["addRepository", { repository: "acme/search" }],
			]),
		);
	});

	it("changes a loop of one's own by its name, and leaves those it doesn't name", async () => {
		const own = [ownLoop(), ownLoop({ loop: "l2" as OwnLoop["loop"], name: "Prices" })];
		const { sent } = await open(shipped(), { own });
		const ownLoops = [ownLoop({ on: false, instruction: "Read less." })];
		await chosen(new File([zipped(filesOf(codeOf({ ...shipped(), ownLoops })))], "factory.zip"));
		await press("Take them");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["switchLoop", { loop: "l1", on: false }],
				["changeLoop", { loop: "l1", change: { instruction: "Read less." } }],
			]),
		);
	});

	it("leads to what is new in a set of skills, and takes each set at the commit of the file", async () => {
		const [old, newer, other] = ["a", "b", "c"].map((digit) => digit.repeat(40)) as [string, string, string];
		const { page, sent } = await open(shipped({ skillSets: [skillSet("acme/skills", old)] }));
		const skillSets = [skillSet("acme/skills", newer), skillSet("acme/more", other)];
		await chosen(new File([zipped(filesOf(codeOf({ ...shipped({ skillSets }), ownLoops: [] })))], "factory.zip"));
		const links = async (name: string) => (await page.screen.findByRole("link", { name })).getAttribute("href");
		assert.equal(await links("See the changes"), `https://github.com/acme/skills/compare/${old}...${newer}`);
		assert.equal(await links("See the set as of then"), `https://github.com/acme/more/tree/${other}`);
		await press("Take them");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["addSkillSet", { repository: "acme/skills", commit: newer }],
				["addSkillSet", { repository: "acme/more", commit: other }],
			]),
		);
	});

	it("takes a model that this Pi offers, and names one that it doesn't", async () => {
		const { serve } = withModels({ offered: [SONNET], byDefault: null });
		const { page, sent } = await open(shipped(), { serve });
		const { provider, model, thinking } = SONNET;
		const steps = {
			code: { model: { provider, model }, thinking },
			review: { model: { provider, model: "gone-1" } },
			ship: { model: { provider: "nobody", model } },
		};
		await chosen(new File([JSON.stringify({ format: "souliane.factory", version: 1, steps })], "factory.json"));
		await page.screen.findByText("This Pi doesn't offer the model gone-1: what names it keeps its own.");
		await press("Take them");
		await waitFor(() =>
			assert.deepEqual(sent(), [["changeStep", { step: "code", model: { provider, model }, thinking }]]),
		);
	});

	it("goes on after a change that is refused, and says why", async () => {
		const refuse = ({ method }: { method: string }) => method === "changeSettings";
		const { page, sent } = await open(shipped(), { refuse });
		const settings = { ...SETTINGS, ...SHIPPED, tries: 5 };
		const from = shipped({ settings, repositories: [repository("acme/search")] });
		await chosen(new File([zipped(filesOf(codeOf({ ...from, ownLoops: [] })))], "factory.zip"));
		await press("Take them");
		await page.screen.findByText("Settings: refused");
		assert.deepEqual(
			sent().map(([method]) => method),
			["changeSettings", "addRepository"],
		);
	});

	it("names what is wrong in it, by file and line", async () => {
		const { page } = await open(shipped());
		const factory = '{\n"format": "souliane.factory",\n"version": 1,\n"settings": { "tries": 50, "keepDays": 7 }\n}';
		await chosen(new File([factory], "factory.json"));
		await page.screen.findByText("factory.json, line 4, settings.tries: write a whole number from 1 to 5.");
		assert.match(planned().textContent, /"keepDays": 7/);
	});

	it("from 0.0.3 with the number of agents at once is read without it, and says so", async () => {
		const { page } = await open(shipped());
		const settings = { agents: 3, tries: 4 };
		await chosen(new File([JSON.stringify({ format: "souliane.factory", version: 1, settings })], "factory.json"));
		await page.screen.findByText("factory.json, line 1, settings.agents: this version doesn't know it.");
		assert.match(planned().textContent, /"tries": 4/);
		assert.doesNotMatch(planned().textContent, /"agents"/);
	});

	it("from 0.0.2 with the private words is read, and says that they are left out", async () => {
		const { page } = await open(shipped());
		const settings = { tries: 4, privateWords: ["Initech"] };
		await chosen(new File([JSON.stringify({ format: "souliane.factory", version: 1, settings })], "factory.json"));
		await page.screen.findByText(
			"factory.json, line 1, settings.privateWords: left out: private words are kept on the page alone, in no file.",
		);
		assert.match(planned().textContent, /"tries": 4/);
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

describe("a file that is read in", () => {
	it("names what is wrong in it with its line and what is wanted there", async () => {
		const { page } = await open(shipped(), { own: [] });
		const file = {
			format: "souliane.factory",
			version: 1,
			settings: { tries: 50, merge: "never", chatsHandOver: "yes" },
			loops: { deploy: {} },
		};
		await chosen(new File([JSON.stringify(file)], "factory.json"));
		for (const text of [
			/settings\.tries.*from 1 to 5/,
			/settings\.merge.*ask, by-itself/,
			/settings\.chatsHandOver/,
			/loops\.deploy/,
		])
			await page.screen.findByText(text);
	});
});
