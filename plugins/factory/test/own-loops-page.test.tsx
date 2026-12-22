// The loops people make themselves: what each line tells, making one from scratch or from the press review, changing,
// deleting, and the card that brings a result.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { TEMPLATES } from "../instructions.generated.ts";
import { OwnLoopNewsCard } from "../own-loop-news.tsx";
import { controls, part, type Shown, type State, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, DOCUMENT, NEW_LOOP, ownLoop, SESSION } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

async function open(ownLoops: State["ownLoops"], options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(state({ ownLoops }), { ...options, part: "loops" });
	await waitFor(() => assert.ok(document.querySelector("[data-factory-own-loops]") !== null));
	return on;
}

const press = async (name: string | RegExp) =>
	on!.page.user.click(await on!.page.screen.findByRole("button", { name }));
const textbox = (name: string) => on!.page.screen.findByRole("textbox", { name });
const line = () => part("own-loop", "own1");
const formClosed = () => assert.ok(document.querySelector("[data-factory-own-form]") === null, "the sheet closed");

describe("an own loop's line", () => {
	it("tells when it runs, its runs and what they brought, with links", async () => {
		const results = [
			{ at: ago(200), title: "Tuesday: a new way to pay", document: DOCUMENT },
			{ at: ago(1640), title: "", document: null },
		];
		const { page } = await open([ownLoop({ results, session: SESSION })]);
		assert.deepEqual(
			[...line().querySelectorAll("li")].map((each) => each.textContent),
			[
				"Press reviewMonday to Friday at 7:00 AM",
				"Last run 3 hours ago",
				"Next run in 20 hours",
				"Tuesday: a new way to pay3 hours ago",
				"Nothing newyesterday",
			],
		);
		const link = (await page.screen.findByRole("link", { name: "Tuesday: a new way to pay" })) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(DOCUMENT));
		const session = (await page.screen.findByRole("link", { name: "Session of the last run" })) as HTMLAnchorElement;
		assert.match(session.href, new RegExp(SESSION));
	});

	for (const [when, words] of [
		[{ kind: "every", minutes: 120 }, "Every 2 hours"],
		[
			{ kind: "days", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], at: "18:30", zone: "Asia/Tokyo" },
			"Every day at 6:30 PM (Asia/Tokyo)",
		],
		[
			{ kind: "days", days: ["mon", "sat"], at: "07:00", zone: "Asia/Tokyo" },
			"Monday and Saturday at 7:00 AM (Asia/Tokyo)",
		],
	] as const)
		it(`says "${words}"`, async () => {
			const { page } = await open([ownLoop({ when: when as never })]);
			await page.screen.findByText(words);
		});

	it("says why its last run brought nothing", async () => {
		const { page } = await open([ownLoop({ failure: { text: "The agent handed in nothing.", at: ago(5) } })]);
		await page.screen.findByText("The agent handed in nothing.");
	});

	it("says when its session waits for an answer", async () => {
		const { page } = await open([ownLoop({ running: true, waits: true, session: SESSION })]);
		await page.screen.findByText("Its session waits for your answer");
	});

	it("is switched, run and deleted by a press", async () => {
		const { page, sent } = await open([ownLoop()]);
		await page.user.click(within(line()).getByRole("switch"));
		await press("Run now: Press review");
		await press("Delete: Press review");
		await page.screen.findByText('Delete "Press review"?');
		await page.user.click(page.screen.getAllByRole("button", { name: "Delete" }).at(-1)!);
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["switchOwnLoop", { loop: "own1", on: false }],
				["runOwnLoop", { loop: "own1" }],
				["removeOwnLoop", { loop: "own1" }],
			]),
		);
	});

	it("asks for no repository in a factory of own loops alone", async () => {
		on = await shown(state({ ownLoops: [ownLoop()], repositories: [], runs: [] }), { part: "loops" });
		await waitFor(() => assert.ok(document.querySelector("[data-factory-own-loop]") !== null));
		assert.equal(document.querySelectorAll("[data-factory-notice]").length, 0);
	});

	it("shows a reader no control", async () => {
		await open([ownLoop()], { ticks: VIEWER });
		assert.deepEqual(controls(part("own-loops", "")), []);
	});
});

// Loops of one's own come as a plugin of their own: until then the page offers none to a factory without one.
describe.skip("making one", () => {
	it("begins the press review with one press, and opens it to be made one's own", async () => {
		const { page, sent, set } = await open([]);
		await press('Add "Press review"');
		const instruction = TEMPLATES["press-review"];
		const when = { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00" };
		await waitFor(() => assert.deepEqual(sent(), [["addOwnLoop", { name: "Press review", instruction, when }]]));
		set({ ownLoops: [ownLoop({ loop: NEW_LOOP, on: false })] });
		await textbox("What the agent does each time");
		assert.deepEqual(page.errors, []);
	});

	it("takes a name, a text and a time, and sends nothing that wasn't chosen", async () => {
		const { page, sent } = await open([]);
		await press("New loop");
		await page.screen.findByText("Give it a name.");
		await page.user.type(await textbox("Name"), "Prices");
		await page.user.type(await textbox("What the agent does each time"), "Compare our prices.");
		for (const day of ["Tuesday", "Thursday", "Friday", "Sunday"]) await press(day);
		fireEvent.change(page.screen.getByLabelText("At", { selector: "input" }), { target: { value: "18:30" } });
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				[
					"addOwnLoop",
					{
						name: "Prices",
						instruction: "Compare our prices.",
						when: { kind: "days", days: ["mon", "wed", "sun"], at: "18:30" },
					},
				],
			]),
		);
		await waitFor(formClosed);
	});

	it("runs again and again when one wants", async () => {
		const { page, sent } = await open([]);
		await press("New loop");
		await page.user.type(await textbox("Name"), "A");
		await page.user.type(await textbox("What the agent does each time"), "B");
		await press("Again and again");
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["addOwnLoop", { name: "A", instruction: "B", when: { kind: "every", minutes: 60 } }],
			]),
		);
	});
});

describe("changing one", () => {
	it("sends only what changed, and keeps what is typed when the sheet closes", async () => {
		const { page, sent } = await open([ownLoop()]);
		await press("Change: Press review");
		await page.user.type(await textbox("What the agent does each time"), " Be short.");
		page.back();
		await page.screen.findByText("Changed, not saved yet.");
		await press("Change: Press review");
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeOwnLoop", { loop: "own1", change: { instruction: "Read the news about web shops. Be short." } }],
			]),
		);
		await waitFor(formClosed);
		assert.ok(page.screen.queryByText("Changed, not saved yet.") === null);
	});
});

// Loops of one's own come as a plugin of their own: until then the page offers none to a factory without one.
describe.skip("the card of a result", () => {
	/** The card over `input`, as the Inbox draws it. */
	async function card(document: typeof DOCUMENT | null, sessions: readonly (typeof SESSION)[] = [SESSION]) {
		const answers: unknown[] = [];
		const { page } = await open([], { sessions });
		const props = {
			workspace: "pi",
			input: { name: "Press review", text: "Tuesday", document, session: SESSION },
			canAnswer: true,
			refreshing: false,
			pending: false,
			answer: async (given: unknown) => void answers.push(given),
		};
		page.render(<OwnLoopNewsCard {...(props as unknown as ComponentProps<typeof OwnLoopNewsCard>)} />);
		return { page, answers };
	}

	it("opens the result, and is put away by a press", async () => {
		const { page, answers } = await card(DOCUMENT);
		const link = (await page.screen.findByRole("link", { name: "Open it" })) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(DOCUMENT));
		await press("Seen");
		await waitFor(() => assert.deepEqual(answers, [{}]));
	});

	it("leads to the session that wrote it, to talk about it, while that is there", async () => {
		const { page } = await card(DOCUMENT);
		const link = (await page.screen.findByRole("link", { name: "Talk about it" })) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(SESSION));
		page.behavior.removeChild(SESSION);
		await waitFor(() => assert.ok(page.screen.queryByRole("link", { name: "Talk about it" }) === null));
		await page.screen.findByRole("link", { name: "Open it" });
	});

	it("opens the session of a run that failed", async () => {
		const { page } = await card(null);
		const link = (await page.screen.findByRole("link", { name: "Open its session" })) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(SESSION));
	});
});
