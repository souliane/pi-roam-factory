// The settings of a factory: what each change sends, the list of repositories, the loops' instructions, and a reader
// who sees the values alone. And the making step.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { waitFor, within } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { FactoryMake } from "../factory-make.tsx";
import { repositoryName } from "../repository-name.ts";
import { unset } from "../step-store.ts";
import { OPUS, type PiModels, SONNET, withModels } from "./models-kit.ts";
import {
	controls,
	PARTICIPANT,
	PLACE,
	part,
	type Shown,
	type State,
	shown,
	state,
	THING,
	VIEWER,
} from "./page-kit.tsx";
import { ago, CATALOG, loops, repository, SETTINGS } from "./sample.ts";

let on: Shown | undefined;
let making: PageStandIns | undefined;
afterEach(async () => {
	await on?.page.close(context);
	await making?.close(context);
	on = undefined;
	making = undefined;
});

/** A model picker that picks Opus. */
const PICKER = componentOf(ModelPicker, ({ value, onChange }) => (
	<button onClick={() => onChange?.(OPUS)} type="button">
		{value?.model ?? "none"}
	</button>
));

const settings = () => document.querySelector<HTMLElement>("[data-factory-settings]");

async function open(now: State = state(), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, { ...options, part: "settings" });
	await waitFor(() => assert.ok(settings() !== null));
	return on;
}

const press = async (name: string | RegExp) =>
	on!.page.user.click(await on!.page.screen.findByRole("button", { name }));
const CHATS = /^Chats here hand their work to Factory/;
const LOOK = /^Look before building/;

/** Opens a step's values. */
const step = async (name: string) => on!.page.user.click(part("step-settings", name).querySelector("button")!);
const field = (name: string | RegExp) => on!.page.screen.findByRole("textbox", { name });

describe("the settings", () => {
	it("save each choice by itself", async () => {
		const { page, sent } = await open();
		await page.user.click(part("agents", ""));
		await page.user.click(await page.screen.findByRole("menuitemradio", { name: "4" }));
		await page.user.click(page.screen.getByText("Merge by itself"));
		await page.user.click(part("every", "review"));
		await page.user.click(await page.screen.findByRole("menuitemradio", { name: "Every 1 hour" }));
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeSettings", { agents: 4 }],
				["changeSettings", { merge: "by-itself" }],
				["changeLoop", { loop: "review", everyMinutes: 60 }],
			]),
		);
	});

	it("have a row for the model, which says what holds while none is chosen", async () => {
		const { serve } = withModels({ offered: [SONNET, OPUS], byDefault: null });
		const { page, sent } = await open(state({ settings: { ...SETTINGS, model: null } }), {
			serve,
			start: { components: [PICKER] },
		});
		const row = part("model", "");
		assert.match(row.textContent, /No model chosen: the agents take Pi's default/);
		await page.user.click(within(row).getByRole("button"));
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { model: OPUS }]]));
	});

	it("switch the look before building on, where its step stands; its model and time are asked for then only", async () => {
		const { page, sent } = await open();
		assert.match(part("step-settings", "check").textContent, /^Checking.*Off/);
		await step("check");
		assert.ok(document.querySelector('[data-factory-minutes="check"]') === null);
		await page.user.click(await page.screen.findByRole("switch", { name: LOOK }));
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { check: true }]]));
		await page.close(context);

		const { page: later } = await open(state({ settings: { ...SETTINGS, check: true } }), { ticks: VIEWER });
		await step("check");
		await later.screen.findByText("Look before building");
		assert.ok(later.screen.queryByRole("switch", { name: LOOK }) === null);
		assert.ok(document.querySelector('[data-factory-minutes="check"]') !== null);
	});

	it("name the repositories with a warning beside merging by itself", async () => {
		const warnings = [{ text: "main isn't protected.", url: "https://github.com/acme/shop/settings/branches" }];
		const { page } = await open(
			state({
				settings: { ...SETTINGS, merge: "by-itself" },
				repositories: [repository("acme/search"), repository("acme/shop", { warnings })],
			}),
		);
		await page.screen.findByText("Before it merges by itself, look at the warnings above: acme/shop.");
		await page.screen.findByText(/^acme\/shop: main isn't protected\./);
	});

	it("take the days sessions are kept, and the private words one on each line", async () => {
		const { page, sent } = await open(state({ settings: { ...SETTINGS, privateWords: ["Initech"] } }));
		await page.user.click(part("keep", ""));
		await page.user.click(await page.screen.findByRole("menuitemradio", { name: "At once" }));
		await press(/^Private words/);
		await page.user.type(await field("One word or name on each line"), "\n Globex \n\nInitech");
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeSettings", { keepDays: 0 }],
				["changeSettings", { privateWords: ["Initech", "Globex"] }],
			]),
		);
	});

	it("save the label as it is left, never an empty one", async () => {
		const { page, sent } = await open();
		const label = await field("Label");
		await page.user.clear(label);
		await page.user.tab();
		await page.screen.findByText("Write a label of 1 to 50 characters.");
		assert.deepEqual(sent(), []);
		await page.user.type(label, "robot");
		await page.user.tab();
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { label: "robot" }]]));
	});

	it("let the chats of the factory's project work themselves, and have no such switch where it has none", async () => {
		const own = { ownPlace: true, address: `/w/pi/${PLACE}/t/${THING}/settings` };
		const { page, sent } = await open(state(), own);
		await page.user.click(await page.screen.findByRole("switch", { name: CHATS }));
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { chatsHandOver: false }]]));
		await page.close(context);
		const reader = await open(state(), { ...own, ticks: VIEWER });
		await reader.page.screen.findByText(CHATS);
		assert.ok(reader.page.screen.queryByRole("switch", { name: CHATS }) === null);
		await reader.page.close(context);
		const { page: inPi } = await open();
		await inPi.screen.findByText("Private words");
		assert.ok(inPi.screen.queryByText(CHATS) === null);
	});

	for (const [who, ticks] of [
		["a viewer", VIEWER],
		["a participant", PARTICIPANT],
	] as const)
		it(`show ${who} the values and no way to change them`, async () => {
			const failure = { text: "The clone is missing.", at: ago(1), retry: false };
			const { page } = await open(state({ repositories: [repository("acme/shop", { failure })] }), { ticks });
			await page.screen.findByText("Ask me");
			await page.screen.findByText("acme/shop: The clone is missing.");
			assert.deepEqual(
				controls(settings()!).filter(
					(name) => !/as shipped|every step|^CheckingOff$|^Every step|^Pictures on GitHub/.test(name),
				),
				[],
			);
			await step("code");
			await page.user.click(part("instruction", "code"));
			await page.screen.findByText("Build what the issue asks for.");
			assert.equal(page.screen.queryAllByRole("textbox").length, 0);
		});
});

describe("the steps", () => {
	const steps = [
		{ ...unset("default"), minutes: 60, tries: 3 },
		{ ...unset("review"), minutes: 30 },
		...(["check", "code", "ship"] as const).map(unset),
	];
	const line = (name: string) => part("step-settings", name).querySelector("button")?.textContent;

	it("say in one line each what is set, and open to change it", async () => {
		const { page, sent } = await open(state({ steps }));
		assert.equal(line("default"), "Every step1 hour · 3 tries");
		assert.equal(line("review"), "Reviewing30 minutes");
		assert.equal(line("code"), "CodingAs in every step");
		await step("review");
		for (const name of ["2 hours", "As in every step"]) {
			await page.user.click(part("minutes", "review"));
			await page.user.click(await page.screen.findByRole("menuitemradio", { name }));
		}
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeStep", { step: "review", minutes: 120 }],
				["changeStep", { step: "review", minutes: null }],
			]),
		);
	});

	it("start as shipped, and the first line alone has the tries", async () => {
		const { page, sent } = await open();
		assert.equal(line("default"), "Every step4 hours · 2 tries");
		await step("default");
		await page.user.click(part("tries", ""));
		assert.ok(page.screen.queryByRole("menuitemradio", { name: "As in every step" }) === null);
		await page.user.click(await page.screen.findByRole("menuitemradio", { name: "4" }));
		await waitFor(() => assert.deepEqual(sent(), [["changeStep", { step: "default", tries: 4 }]]));
	});

	it("say of the check before building that it is off, whatever is set for it", async () => {
		const set = steps.map((each) => (each.step === "check" ? { ...each, minutes: 30 } : each));
		const { page } = await open(state({ steps: set }));
		assert.equal(line("check"), "CheckingOff");
		await page.close(context);
		await open(state({ steps: set, settings: { ...SETTINGS, check: true } }));
		assert.equal(line("check"), "Checking30 minutes");
	});
});

describe("a loop's instruction", () => {
	it("is changed and saved, and what is typed survives closing the sheet", async () => {
		const { page, sent } = await open();
		await step("review");
		await page.user.click(part("instruction", "review"));
		const text = await field("What an agent is told when Reviewing starts it.");
		await page.user.type(text, " Be kind.");
		page.back();
		await page.screen.findByText("Changed, not saved yet.");
		await page.user.click(part("instruction", "review"));
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [["changeLoop", { loop: "review", instruction: "Review the change. Be kind." }]]),
		);
		await page.screen.findByText("Saved.");
	});

	it("goes back to the shipped text after a question", async () => {
		const own = loops().map((loop) => ({ ...loop, shipped: loop.loop !== "code" }));
		const { page, sent } = await open(state({ loops: own }));
		await step("code");
		await page.screen.findByText("Not the shipped text.");
		await page.user.click(part("instruction", "code"));
		await press("Back to the shipped text");
		await page.screen.findByText("This replaces your text for Coding.");
		await page.user.click(page.screen.getAllByRole("button", { name: "Back to the shipped text" }).at(-1)!);
		await waitFor(() => assert.deepEqual(sent(), [["changeLoop", { loop: "code", instruction: null }]]));
	});
});

describe("the list of repositories", () => {
	it("tells each check's answer", async () => {
		const { page, set } = await open(state({ repositories: [repository("acme/shop", { checking: true })] }));
		await page.screen.findByText("Checking GitHub and the clone…");
		set({ repositories: [repository("acme/shop", { checkedAt: ago(3) })] });
		await page.screen.findByText("Everything is in place, checked 3 minutes ago.");
		const warnings = [{ text: "main isn't protected.", url: "https://github.com/acme/shop/settings/branches" }];
		set({ repositories: [repository("acme/shop", { checkedAt: ago(3), warnings })] });
		await page.screen.findByText("It works, checked 3 minutes ago. Please look at what stands below.");
	});

	it("adds all public ones at once, without forks, archived ones and those already there", async () => {
		const { page, sent } = await open();
		await press("Add repositories");
		await press("Choose all public ones (2)");
		await press("Add 2");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["addRepository", { repository: "acme/search" }],
				["addRepository", { repository: "acme/emails" }],
			]),
		);
		await waitFor(() => assert.ok(document.querySelector("[data-factory-add]") === null, "the sheet closed"));
		assert.deepEqual(page.errors, []);
	});

	it("goes on with the rest after a refusal in the middle", async () => {
		const { page, sent } = await open(state(), {
			refuse: ({ method }, before) => method === "addRepository" && before === 1,
		});
		await press("Add repositories");
		await press("Choose all public ones (2)");
		await press("Add 2");
		await press("Add 1");
		await waitFor(() =>
			assert.deepEqual(
				sent().map(([, args]) => args),
				[{ repository: "acme/search" }, { repository: "acme/emails" }, { repository: "acme/emails" }],
			),
		);
		await waitFor(() => assert.ok(document.querySelector("[data-factory-add]") === null, "the sheet closed"));
		assert.deepEqual(page.errors, []);
	});

	it("reads them from GitHub at the first opening, and shows why that failed", async () => {
		const unread = { ...CATALOG, readAt: null, repositories: [] };
		const { page, sent, set } = await open(state({ catalog: unread }));
		await press("Add repositories");
		await waitFor(() => assert.deepEqual(sent(), [["findRepositories", undefined]]));
		set({ catalog: { ...unread, reading: true } });
		await page.screen.findByText("Reading your repositories from GitHub…");
		const failure = { text: "GitHub didn't answer in time.", at: ago(0), retry: false };
		set({ catalog: { ...unread, failure } });
		await page.screen.findByText("GitHub didn't answer in time.");
	});

	it("takes a name or an address typed that isn't in the list", async () => {
		const { page, sent } = await open();
		await press("Add repositories");
		await page.user.type(
			await page.screen.findByRole("textbox", { name: "Search, or type owner/name" }),
			"https://github.com/acme/new-shop",
		);
		await page.user.click(await page.screen.findByText("acme/new-shop"));
		await press("Add 1");
		await waitFor(() => assert.deepEqual(sent(), [["addRepository", { repository: "acme/new-shop" }]]));
	});

	it("puts a review's pictures on GitHub or not, one by one", async () => {
		const repositories = [
			repository("acme/shop", { picturesOnGitHub: false }),
			repository("acme/stock", { picturesOnGitHub: true, public: false }),
		];
		const { page, sent } = await open(state({ repositories }));
		await press(/^Pictures on GitHub.*on in 1 of 2$/);
		await page.screen.findByText("The repository is public, so everybody sees them.");
		await page.user.click(await page.screen.findByRole("switch", { name: /^acme\/shop/ }));
		await waitFor(() =>
			assert.deepEqual(sent(), [["changeRepository", { repository: "acme/shop", picturesOnGitHub: true }]]),
		);
	});

	it("removes one after a question", async () => {
		const { page, sent } = await open();
		await press("Remove: acme/shop");
		const question = (await page.screen.findByText("Remove acme/shop?")).closest<HTMLElement>(
			"[data-things-confirm-popover]",
		);
		await page.user.click(within(question!).getByRole("button", { name: "Remove" }));
		await waitFor(() => assert.deepEqual(sent(), [["removeRepository", { repository: "acme/shop" }]]));
	});
});

describe("the making step", () => {
	const place = SETTINGS.location as Location;
	const CHOOSE = "Choose a folder";

	type Prefill = ComponentProps<typeof FactoryMake>["prefill"];

	/** The step with a folder picker of one folder and a model picker that picks Opus; what it tells its frame, in order. */
	async function make(prefill?: Prefill, pi: PiModels = { offered: [SONNET], byDefault: SONNET }) {
		const told: unknown[] = [];
		const { tree, serve } = withModels(pi);
		const page = await pageStandIns(
			{
				tree,
				serve: [...serve],
				builtIns: ["things", "transcript", "mentions", "preferences"],
				components: [
					PICKER,
					componentOf(LocationPicker, ({ onChange }) => (
						<button onClick={() => onChange?.(place as never)} type="button">
							{CHOOSE}
						</button>
					)),
				],
			},
			context,
		);
		making = page;
		page.render(
			<FactoryMake
				blocked={false}
				onState={(now) => void told.push(now)}
				prefill={prefill}
				workspace={ids.workspace("pi")}
			/>,
		);
		return { page, told };
	}

	const READY = { location: place, preset: "working" };

	it("names Pi's default model, and leaves it Pi's", async () => {
		const { page, told } = await make(READY);
		await page.screen.findByText(/^Claude Sonnet, Pi's default for new sessions/);
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "ready", input: READY }));
	});

	it("asks for the model where Pi has no default, with the first one offered filled in", async () => {
		const { page, told } = await make(READY, { offered: [SONNET, OPUS], byDefault: null });
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "ready", input: { ...READY, model: SONNET } }));
		await page.user.click(page.screen.getByRole("button", { name: SONNET.model }));
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "ready", input: { ...READY, model: OPUS } }));
	});

	it("asks too when Pi's default isn't offered any more", async () => {
		const { told } = await make(READY, { offered: [OPUS], byDefault: SONNET });
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "ready", input: { ...READY, model: OPUS } }));
	});

	it("makes no factory while there is no model at all", async () => {
		const { told } = await make(READY, { offered: [], byDefault: null });
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "missing", line: "Choose a model for the agents." }));
	});

	it("asks for the folder, the repositories and what shall run", async () => {
		const { page, told } = await make();
		await page.screen.findByText(/the factory checks at once whether it can use the repositories/);
		assert.deepEqual(told.at(-1), { kind: "missing", line: "Choose the folder for the clones." });
		await page.user.click(page.screen.getByRole("button", { name: CHOOSE }));
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "missing", line: "Choose what shall run." }));
		await page.user.click(page.screen.getByText("Reviews only"));
		await waitFor(() =>
			assert.deepEqual(told.at(-1), { kind: "ready", input: { location: place, preset: "reviews" } }),
		);
		const names = page.screen.getByRole("textbox", { name: /Repositories/ });
		await page.user.type(names, "acme/shop, acme");
		await waitFor(() =>
			assert.deepEqual(told.at(-1), { kind: "missing", line: "Write the repository as owner/name." }),
		);
		await page.user.type(names, "/search https://github.com/acme/emails");
		const repositories = ["acme/shop", "acme/search", "acme/emails"];
		await waitFor(() =>
			assert.deepEqual(told.at(-1), { kind: "ready", input: { location: place, preset: "reviews", repositories } }),
		);
	});

	it("starts from what an agent filled in", async () => {
		const input = { location: place, preset: "working", repositories: ["acme/shop", "acme/search"] };
		const { page, told } = await make(input);
		await waitFor(() => assert.deepEqual(told.at(-1), { kind: "ready", input }));
		const names = page.screen.getByRole("textbox", { name: /Repositories/ }) as HTMLInputElement;
		assert.equal(names.value, "acme/shop, acme/search");
	});

	it("reads a repository from what people paste", () => {
		const read = [
			" acme/shop ",
			"https://github.com/acme/shop",
			"github.com/acme/shop.git",
			"https://github.com/acme/shop/pull/12",
			"acme",
			"https://example.com/acme/shop",
			"",
		].map(repositoryName);
		assert.deepEqual(read, ["acme/shop", "acme/shop", "acme/shop", "acme/shop", undefined, undefined, undefined]);
	});
});
