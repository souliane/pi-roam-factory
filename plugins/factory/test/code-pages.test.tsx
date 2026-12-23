// The settings compared with what is shipped, saved as files and read from them, on the page.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type RequestId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor, within } from "@testing-library/dom";
import type { Loop as OwnLoop } from "../../loops/contract.ts";
import { loop as ownLoop } from "../../loops/test/sample.ts";
import type { Code } from "../code.ts";
import { codeOf } from "../code.ts";
import type { Change } from "../code-change.ts";
import { filesOf } from "../code-files.ts";
import { CodeQuestionCard, CodeQuestionLine } from "../code-question-card.tsx";
import { changesOut, codeOut } from "../code-stored.ts";
import type { CodeSource } from "../code-sync.ts";
import { SHIPPED, SHIPPED_MINUTES } from "../shipped.ts";
import { stepsOf } from "../step-members.ts";
import { unset } from "../step-store.ts";
import type { StepSettings } from "../steps.ts";
import { unzipped, zipped } from "../zip.ts";
import { type Shown, type State, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, loops, repository, SETTINGS } from "./sample.ts";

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

	it("tells a switch in words, and takes it back", async () => {
		const settings = { ...SETTINGS, ...SHIPPED, chatsHandOver: false };
		const { page, sent } = await open(shipped({ settings }));
		await press(/^1 thing isn't as shipped/);
		await page.screen.findByText("Now: Off. Shipped: On.");
		await press("Back to shipped: Chats here hand their work to Factory");
		await waitFor(() => assert.deepEqual(sent(), [["changeSettings", { chatsHandOver: true }]]));
	});

	it("is seen by a reader, who can take nothing back", async () => {
		const { page } = await open(shipped({ settings: { ...SETTINGS, ...SHIPPED, tries: 5 } }), { ticks: VIEWER });
		await press(/^1 thing isn't as shipped/);
		await page.screen.findByText("Now: 5. Shipped: 2.");
		assert.equal(page.screen.queryByRole("button", { name: /^Back to shipped/ }), null);
		assert.equal(page.screen.queryByText("As files"), null);
	});
});

describe("the settings from before", () => {
	const left = (settings: Code["settings"]) => ({ code: codeOut({ settings, loops: {} }), at: ago(3) });
	const copy = () => ({ writtenAt: ago(5), failure: null });

	it("are shown one by one and taken over, and then nobody speaks of them any more", async () => {
		const { page, sent } = await open(shipped({ copy: copy(), before: left({ agents: 5 }) }));
		await page.screen.findByText(
			"A factory that was in this folder before left its settings, written 3 minutes ago. Its history isn't in them.",
		);
		await press("Look at them");
		await within(planned()).findByText("Agents at once");
		assert.deepEqual(sent(), []);
		await press("Make this change");
		await waitFor(() => assert.equal(sent().at(-1)?.[0], "leaveBefore"));
		assert.deepEqual(sent()[0], ["changeSettings", { agents: 5 }]);
	});

	it("are left alone", async () => {
		const { sent } = await open(shipped({ copy: copy(), before: left({ agents: 5 }) }));
		await press("Leave them");
		await waitFor(() =>
			assert.deepEqual(
				sent().map(([method]) => method),
				["leaveBefore"],
			),
		);
	});

	it("aren't mentioned where they say the same; that a copy is kept is said below", async () => {
		const { page } = await open(shipped({ copy: copy(), before: left({}) }));
		await page.screen.findByText(/^A copy of all this is kept beside the clones, .* Written 5 minutes ago\.$/);
		assert.equal(page.screen.queryByText(/left its settings/), null);
	});

	it("are nothing for somebody who may only look", async () => {
		const { page } = await open(shipped({ copy: copy(), before: left({ agents: 5 }) }), { ticks: ["read"] });
		assert.equal(page.screen.queryByText(/left its settings/), null);
	});

	it("tell why no copy could be written", async () => {
		const { page } = await open(shipped({ copy: { writtenAt: null, failure: "The disk is full." } }));
		await page.screen.findByText("The copy beside the clones could not be written: The disk is full.");
	});
});

describe("a factory as files", () => {
	it("is saved, with repositories and private words only when a person says so", async () => {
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
		await page.user.click(page.screen.getByRole("checkbox", { name: "With the private words" }));
		const whole = await saved();
		assert.deepEqual(whole.repositories, ["acme/shop"]);
		assert.ok("privateWords" in whole.settings);
	});

	it("is read in: what would change shows first, then each change is made", async () => {
		const { page, sent } = await open(shipped(), { own: [] });
		const ownLoops = [ownLoop({ when: { kind: "every", minutes: 60 } })];
		const from = shipped({
			settings: { ...SETTINGS, ...SHIPPED, merge: "by-itself" },
			repositories: [repository("acme/shop"), repository("acme/search")],
		});
		await chosen(new File([zipped(filesOf(codeOf({ ...from, ownLoops })))], "factory.zip"));
		await page.screen.findByText("Ask me → Merge by itself");
		await within(planned()).findByText("New loop: Press review");
		await within(planned()).findByText("New repository: acme/search");
		assert.deepEqual(sent(), []);
		await press("Make these 3 changes");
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
		await press("Make these 2 changes");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["switchLoop", { loop: "l1", on: false }],
				["changeLoop", { loop: "l1", change: { instruction: "Read less." } }],
			]),
		);
	});

	it("goes on after a change that is refused, and says why", async () => {
		const refuse = ({ method }: { method: string }) => method === "changeSettings";
		const { sent } = await open(shipped(), { refuse });
		const settings = { ...SETTINGS, ...SHIPPED, agents: 5 };
		const from = shipped({ settings, repositories: [repository("acme/search")] });
		await chosen(new File([zipped(filesOf(codeOf({ ...from, ownLoops: [] })))], "factory.zip"));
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

describe("the repository with the factory's code", () => {
	const code = (settings: Code["settings"]) => codeOut({ settings, loops: {} });
	const SOURCE: CodeSource = {
		repository: "acme/factory",
		looking: false,
		lookedAt: null,
		commit: { head: "c1", url: "https://github.com/acme/factory/commit/c1" },
		took: ["Tries: 3"],
		problems: [],
		failure: null,
		there: code({ agents: 2 }),
		said: code({ agents: 2 }),
		owed: [],
		asking: 0,
		cannot: [],
		isPublic: false,
		proposing: false,
		proposed: null,
	};

	it("tells how long ago it was looked at, as time goes by", async (t) => {
		t.mock.timers.enable({ apis: ["setInterval"] });
		const { page } = await open(shipped({ code: { ...SOURCE, lookedAt: ago(0) } }));
		await page.screen.findByText("Looked just now.");
		const later = Date.now() + 3 * 60_000;
		t.mock.method(Date, "now", () => later);
		t.mock.timers.tick(30_000);
		await page.screen.findByText("Looked 3 minutes ago.");
	});

	it("goes back to the repository it had when Escape is pressed", async () => {
		const { page, sent } = await open(shipped({ code: SOURCE }));
		const field = await page.screen.findByRole("textbox", { name: "The factory's repository" });
		await page.user.type(field, "-new{Escape}");
		assert.equal((field as HTMLInputElement).value, "acme/factory");
		assert.deepEqual(sent(), []);
	});

	it("is chosen by its name or its address, and given up by an empty one", async () => {
		const { page, sent } = await open(shipped());
		const field = await page.screen.findByRole("textbox", { name: "The factory's repository" });
		await page.user.type(field, "https://github.com/acme/factory{Enter}");
		await waitFor(() => assert.deepEqual(sent(), [["followCode", { repository: "acme/factory" }]]));
	});

	it("says what it changed and what was changed here only, which can be proposed", async () => {
		const settings = { ...SETTINGS, ...SHIPPED, agents: 4 };
		const { page, sent } = await open(shipped({ settings, code: { ...SOURCE, lookedAt: ago(3) } }));
		await page.screen.findByText("Looked 3 minutes ago.");
		await page.screen.findByText("Tries: 3");
		await page.screen.findByText("1 thing was changed here only");
		await page.screen.findByText("Together, over all your repositories. Shipped: 2. Changed here.");
		await press("Propose to the repository");
		await press("Look now");
		await waitFor(() =>
			assert.deepEqual(
				sent().map(([method]) => method),
				["proposeCode", "lookAtCode"],
			),
		);
	});

	it("offers no second pull request while one is open", async () => {
		const proposed = "https://github.com/acme/factory/pull/7";
		const { page } = await open(shipped({ code: { ...SOURCE, there: "", said: "", proposed } }));
		await page.screen.findByText("Your changes wait in a pull request. Merge or close it, then look again.");
		assert.equal((await page.screen.findByRole("link", { name: "The pull request" })).getAttribute("href"), proposed);
		assert.equal(page.screen.queryByRole("button", { name: "Propose to the repository" }), null);
	});

	it("says what can't be taken, and what the file there says nothing about", async () => {
		const settings = { ...SETTINGS, ...SHIPPED, label: "robot" };
		const cannot = ["Model: clever-1 isn't offered here."];
		const { page } = await open(shipped({ settings, code: { ...SOURCE, cannot } }));
		await page.screen.findByText(cannot[0]!);
		await page.screen.findByText("Changed here, and the repository's file says nothing about it");
		assert.equal(page.screen.queryByRole("button", { name: "Propose to the repository" }), null);
	});

	it("proposes no private repository's name where everybody reads", async () => {
		const there = codeOut({ settings: { agents: 2 }, loops: {}, repositories: [] });
		const repositories = [repository("acme/secret", { public: false }), repository("acme/shop", { public: true })];
		const { page } = await open(shipped({ repositories, code: { ...SOURCE, there, said: there, isPublic: true } }));
		await page.screen.findByText("1 thing was changed here only");
		await page.screen.findByText("New repository: acme/shop");
		await page.screen.findByText("Not proposed, since everybody could read these names there");
	});

	it("says under the model of a step that it comes from there", async () => {
		const model = { provider: "p1", model: "careful-2" } as unknown as NonNullable<StepSettings["model"]>;
		const steps = stepsOf([{ ...unset("review"), model }], SETTINGS);
		const there = codeOut({ settings: {}, steps: { review: { model } }, loops: {} });
		await open(shipped({ steps, code: { ...SOURCE, there, said: there } }));
		const review = document.querySelector<HTMLElement>('[data-factory-step-settings="review"]')!;
		await on!.page.user.click(within(review).getAllByRole("button")[0]!);
		await within(review).findByText("Shipped: as in every step. From acme/factory.");
	});

	it("says that new things there wait for an answer", async () => {
		const { page } = await open(shipped({ code: { ...SOURCE, there: code({ agents: 6 }), asking: 1 } }));
		await page.screen.findByText("1 new thing waits for your answer in the Inbox.");
	});

	it("names what is wrong there", async () => {
		const problems = ["factory.json, line 5, settings.agents: write a whole number from 1 to 10."];
		const { page } = await open(shipped({ code: { ...SOURCE, problems } }));
		await page.screen.findByText("Nothing was taken over, since this is wrong there");
		await page.screen.findByText(problems[0]!);
		assert.equal(page.screen.queryByRole("button", { name: "Propose to the repository" }), null);
	});

	it("without a factory.json yet can be filled with what stands here", async () => {
		await open(shipped({ code: { ...SOURCE, there: "", said: "", took: [] } }));
		assert.ok(await button("Propose to the repository"));
	});
});

describe("a file that is read in", () => {
	it("names what is wrong in it with its line and what is wanted there", async () => {
		const { page } = await open(shipped(), { own: [] });
		const file = {
			format: "souliane.factory",
			version: 1,
			settings: { agents: 50, merge: "never", chatsHandOver: "yes" },
			loops: { deploy: {} },
		};
		await chosen(new File([JSON.stringify(file)], "factory.json"));
		for (const text of [
			/settings\.agents.*from 1 to 10/,
			/settings\.merge.*ask, by-itself/,
			/settings\.chatsHandOver/,
			/loops\.deploy/,
		])
			await page.screen.findByText(text);
	});
});

describe("the card about new values", () => {
	it("asks in one line, for one thing and for more, from the repository and from an update", async () => {
		const { page } = await open(shipped());
		const line = (about: "repository" | "shipped", count: number) => {
			const input = { about, repository: "acme/factory", url: "", changes: Array.from({ length: count }, () => "") };
			return (
				<p key={`${about}${count}`}>
					<CodeQuestionLine input={input} />
				</p>
			);
		};
		page.render([line("repository", 1), line("repository", 2), line("shipped", 1), line("shipped", 2)]);
		for (const text of [
			"1 thing is new in acme/factory. Take it over?",
			"2 things are new in acme/factory. Take them over?",
			"This update brings a new text for a loop where you have your own. Take it over?",
			"This update brings 2 new texts for loops where you have your own. Take them over?",
		])
			await page.screen.findByText(text);
	});

	const CHANGES: Change[] = [
		{ kind: "setting", name: "agents", from: 2, to: 6 },
		{ kind: "loop", loop: "ship", field: "text", from: "My way.\nSlowly.", to: null },
	];

	async function card(changes = CHANGES, over: Partial<Parameters<typeof CodeQuestionCard>[0]> = {}) {
		const { page } = await open(shipped());
		const answers: unknown[] = [];
		page.render(
			<CodeQuestionCard
				answer={async (answer) => {
					answers.push(answer);
				}}
				asker="Factory"
				canAnswer
				compact={false}
				decline={() => Promise.resolve()}
				draft={undefined}
				failed={false}
				input={{
					about: "repository",
					repository: "acme/factory",
					url: "https://github.com/acme/factory/commit/c2",
					changes: changesOut(changes),
				}}
				mine={undefined}
				openSheet={() => undefined}
				pending={false}
				place="Shop"
				progress={{ answered: 0, declined: 0, of: 1 }}
				refreshing={false}
				request={"r1" as RequestId}
				setDraft={() => undefined}
				status="open"
				why=""
				workspace={ids.workspace("pi")}
				{...over}
			/>,
		);
		return { page, answers };
	}

	it("says how much was taken once you answered, and that an answer didn't arrive", async () => {
		const { page } = await card(CHANGES, {
			status: "resolved",
			canAnswer: false,
			mine: { take: ["settings.agents"] },
		});
		await page.screen.findByText("You took 1.");
		assert.equal(page.screen.queryByRole("button", { name: "Take all" }), null);
		await on!.page.close(context);
		await card(CHANGES, { failed: true });
		await on!.page.screen.findByText("Your answer didn't arrive. Try again.");
	});

	it("shows each value here and there, and takes all", async () => {
		const { page, answers } = await card();
		await page.screen.findByText("2 → 6");
		await press("Show the lines: Shipping: Instruction");
		await page.screen.findByText("Slowly.");
		await press("Take all");
		assert.deepEqual(answers, [{ take: ["settings.agents", "loops.ship.text"] }]);
	});

	it("leads to what a set of skills says there, and to what is new in it, before anybody says yes", async () => {
		const [from, to] = ["a".repeat(40), "b".repeat(40)];
		const { page } = await card([
			{ kind: "skill-set", repository: "acme/skills", from, to },
			{ kind: "skill-set", repository: "acme/more", from: null, to },
			{ kind: "skill-order", from: ["acme/skills", "acme/more"], to: ["acme/more", "acme/skills"] },
		]);
		await page.screen.findByText("acme/skills and acme/more → acme/more and acme/skills");
		const hrefs = async (name: string) => (await page.screen.findByRole("link", { name })).getAttribute("href");
		assert.equal(await hrefs("See the changes"), `https://github.com/acme/skills/compare/${from}...${to}`);
		assert.equal(await hrefs("See the set as of then"), `https://github.com/acme/more/tree/${to}`);
	});

	it("names each model's provider, also that of a new loop", async () => {
		const model = (provider: string) =>
			({ provider, model: "clever-1", thinking: "high" }) as unknown as NonNullable<Code["settings"]["model"]>;
		const { page } = await card([
			{ kind: "setting", name: "model", from: model("p1"), to: model("p2") },
			{
				kind: "new-own",
				made: { name: "Night", on: true, when: { kind: "every", minutes: 60 }, model: model("p3"), text: "Look." },
			},
		]);
		await page.screen.findByText("clever-1 from p1, thinking high → clever-1 from p2, thinking high");
		await page.screen.findByText("Every 1 hour, on; clever-1 from p3, thinking high");
	});

	it("takes only what is chosen, or nothing", async () => {
		const { page, answers } = await card();
		await press("Choose");
		await page.user.click(await page.screen.findByRole("checkbox", { name: "Agents at once" }));
		await press("Take the chosen ones (1)");
		await press("Keep mine");
		assert.deepEqual(answers, [{ take: ["settings.agents"] }, { take: [] }]);
	});
});
