// The loops people make themselves: what each line tells, making one from scratch or from the press review, changing,
// deleting, and the card that brings a result.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type FolderPath } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import type { ComponentProps } from "react";
import { deviceZone } from "../../shared/when.ts";
import { LOOP_TEMPLATES, type Loop, LoopsKind, type NewLoop } from "../contract.ts";
import { NewsCard } from "../news-card.tsx";
import { TEMPLATES } from "../templates.generated.ts";
import { controls, DEVICE, type Shown, shown, VIEWER } from "./page-kit.tsx";
import { ago, DOCUMENT, loop, NEW_LOOP, SESSION } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

async function open(loops: readonly Loop[] | undefined, options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(loops, options);
	if (options.settings !== true) await waitFor(() => assert.ok(document.querySelector("[data-loops]") !== null));
	return on;
}

const press = async (name: string | RegExp) =>
	on!.page.user.click(await on!.page.screen.findByRole("button", { name }));
const textbox = (name: string) => on!.page.screen.findByRole("textbox", { name });
const line = () => document.querySelector<HTMLElement>('[data-loop="l1"]')!;
const formClosed = () => assert.ok(document.querySelector("[data-loop-form]") === null, "the sheet closed");

describe("a loop's line", () => {
	it("tells when it runs, its runs and what they brought, with links", async () => {
		const results = [
			{ at: ago(200), title: "Tuesday: a new way to pay", document: DOCUMENT },
			{ at: ago(1640), title: "", document: null },
		];
		const { page } = await open([loop({ results, session: SESSION })]);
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
			const { page } = await open([loop({ when: when as never })]);
			await page.screen.findByText(words);
		});

	it("says why its last run brought nothing", async () => {
		const { page } = await open([loop({ failure: { text: "The agent handed in nothing.", at: ago(5) } })]);
		await page.screen.findByText("The agent handed in nothing.");
	});

	it("says when its session waits for an answer", async () => {
		const { page } = await open([loop({ running: true, waits: true, session: SESSION })]);
		await page.screen.findByText("Its session waits for your answer");
	});

	it("is switched, run and deleted by a press", async () => {
		const { page, sent } = await open([loop()]);
		await page.user.click(within(line()).getByRole("switch"));
		await press("Run now: Press review");
		await press("Delete: Press review");
		await page.screen.findByText('Delete "Press review"?');
		await page.user.click(page.screen.getAllByRole("button", { name: "Delete" }).at(-1)!);
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["switchLoop", { loop: "l1", on: false }],
				["runLoop", { loop: "l1" }],
				["removeLoop", { loop: "l1" }],
			]),
		);
	});

	it("shows a reader no control", async () => {
		await open([loop()], { ticks: VIEWER });
		assert.deepEqual(controls(document.querySelector("[data-loops]")!), []);
	});
});

describe("what a loop can reach", () => {
	const at = (machine: string) => ({ machine: machine as MachineId, folder: "/srv/press" as FolderPath });

	for (const [where, location] of [
		["where new sessions start, which nobody chose", null],
		["on the machine Pi runs on", at(DEVICE)],
	] as const)
		it(`is said on its line when it works as Pi's own user: ${where}`, async () => {
			const { page } = await open([loop({ location })]);
			await page.screen.findByText(/^It works as the user that runs Pi/);
		});

	it("is no warning on a machine of its own", async () => {
		const { page } = await open([
			loop({ loop: NEW_LOOP, name: "Tidy up", location: at(DEVICE) }),
			loop({ location: at("ssh-1") }),
		]);
		const [note, ...more] = await page.screen.findAllByText(/^It works as the user that runs Pi/);
		assert.equal(note!.closest("[data-loop]")!.getAttribute("data-loop"), NEW_LOOP);
		assert.deepEqual(more, []);
	});
});

describe("making one", () => {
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
					"addLoop",
					{
						name: "Prices",
						instruction: "Compare our prices.",
						when: { kind: "days", days: ["mon", "wed", "sun"], at: "18:30", zone: deviceZone() },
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
			assert.deepEqual(sent(), [["addLoop", { name: "A", instruction: "B", when: { kind: "every", minutes: 60 } }]]),
		);
	});
});

describe("the ready-made ones", () => {
	it("say what each does, and one is added once, when it is saved, which is said", async () => {
		const { page, sent } = await open([loop()]);
		await press("Ready-made loops");
		const offered = [...document.querySelectorAll<HTMLElement>("[data-loop-template]")];
		assert.deepEqual(
			offered.map((row) => row.getAttribute("data-loop-template")),
			LOOP_TEMPLATES.map(({ template }) => template),
		);
		await page.screen.findByText(/^Work left lying for 14 days/);
		await press(/^Bug hunt/);
		await page.user.type(await textbox("Name"), " in the shop");
		assert.deepEqual(sent(), [], "nothing is added before Save");
		await press("Save");
		await page.screen.findByText(
			'Saved: "Bug hunt in the shop". It is off: switch it on here when it is as you want it.',
		);
		formClosed();
		assert.ok(document.querySelector("[data-loop-template]") === null, "the ready-made ones are closed, too");
		const [[method, made], ...more] = sent() as [[string, NewLoop]];
		assert.deepEqual(
			[method, made.name, made.on, made.instruction, more],
			["addLoop", "Bug hunt in the shop", undefined, TEMPLATES["bug-hunt"]!.trim(), []],
		);
		await press("Ready-made loops");
		assert.equal(page.screen.queryByText(/^Saved:/) !== null, true);
		await press(/^Press review/);
		assert.ok(page.screen.queryByText(/^Saved:/) === null);
	});

	it("keep what was written into one and not saved", async () => {
		const { page, sent } = await open([]);
		await press("Ready-made loops");
		await press(/^Bug hunt/);
		await page.user.type(await textbox("Name"), "!");
		page.back();
		await waitFor(formClosed);
		await press("Ready-made loops");
		await press(/^Bug hunt/);
		assert.equal(((await textbox("Name")) as HTMLInputElement).value, "Bug hunt!");
		assert.deepEqual(sent(), []);
	});
});

describe("the first one in a place", () => {
	it("makes the place's list with it", async () => {
		const { page, sent } = await open(undefined, { makes: true });
		await press("Ready-made loops");
		await press(/^Press review/);
		await press("Save");
		const instruction = TEMPLATES["press-review"]!.trim();
		const when = { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00", zone: deviceZone() };
		const loops = [{ name: "Press review", instruction, when }];
		await waitFor(() =>
			assert.deepEqual(sent(), [["makeThing", { kind: LoopsKind.name, name: "Loops", input: { loops } }]]),
		);
		await page.screen.findByText(/^Saved: "Press review"/);
	});

	it("isn't offered to who may make nothing there", async () => {
		const { page } = await open(undefined);
		await page.screen.findByText(/There is none yet\./);
		assert.deepEqual(controls(document.querySelector("[data-loops]")!), []);
	});
});

describe("changing one", () => {
	it("sends only what changed, and keeps what is typed when the sheet closes", async () => {
		const { page, sent } = await open([loop()]);
		await press("Change: Press review");
		await page.user.type(await textbox("What the agent does each time"), " Be short.");
		page.back();
		await page.screen.findByText("Changed, not saved yet.");
		await press("Change: Press review");
		await press("Save");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["changeLoop", { loop: "l1", change: { instruction: "Read the news about web shops. Be short." } }],
			]),
		);
		await waitFor(formClosed);
		assert.ok(page.screen.queryByText("Changed, not saved yet.") === null);
	});
});

describe("two people changing one loop", () => {
	it("each save only what they changed themselves", async () => {
		const { page, sent, set } = await open([loop()]);
		await press("Change: Press review");
		await page.user.type(await textbox("What the agent does each time"), " Be short.");
		set([loop({ name: "News", when: { kind: "every", minutes: 60 } })]);
		await page.screen.findByText("Every 1 hour");
		await press("Save");
		const instruction = "Read the news about web shops. Be short.";
		await waitFor(() => assert.deepEqual(sent(), [["changeLoop", { loop: "l1", change: { instruction } }]]));
	});
});

describe("where a loop works", () => {
	it("goes back to where new sessions start", async () => {
		const location = { machine: "m1" as MachineId, folder: "/srv/shop" as FolderPath };
		const { page, sent } = await open([loop({ location })]);
		await press("Change: Press review");
		await page.user.click(await page.screen.findByText("Back to the default"));
		await press("Save");
		await waitFor(() => assert.deepEqual(sent(), [["changeLoop", { loop: "l1", change: { location: null } }]]));
	});
});

describe("a list's own page", () => {
	it("shows its loops, and adds one to it", async () => {
		const { page, sent } = await open([loop()], { view: true });
		await page.screen.findByText("Press review");
		await press("Ready-made loops");
		await page.user.click(await page.screen.findByText("Bug hunt"));
		await press("Save");
		await page.screen.findByText(/^Saved: "Bug hunt"/);
		await waitFor(() =>
			assert.deepEqual(
				sent().map(([method]) => method),
				["addLoop"],
			),
		);
	});
});

describe("the card of a result", () => {
	/** The card over `input`, as the Inbox draws it. */
	async function card(document: typeof DOCUMENT | null, sessions: readonly (typeof SESSION)[] = [SESSION]) {
		const answers: unknown[] = [];
		const { page } = await open([], { sessions });
		const props = {
			request: "news",
			workspace: "pi",
			input: { name: "Press review", text: "Tuesday", document, session: SESSION },
			canAnswer: true,
			refreshing: false,
			pending: false,
			answer: async (given: unknown) => void answers.push(given),
		};
		page.render(<NewsCard {...(props as unknown as ComponentProps<typeof NewsCard>)} />);
		return { page, answers };
	}

	it("opens the result, and is put away by a press", async () => {
		const { page, answers } = await card(DOCUMENT);
		const link = (await page.screen.findByRole("link", { name: "Open it" })) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(DOCUMENT));
		const seen = (await page.screen.findByRole("button", { name: "Seen" })) as HTMLButtonElement;
		await page.user.click(seen);
		await waitFor(() => assert.equal(seen.disabled, false));
		assert.deepEqual(answers, [], "it had just appeared");
		await page.user.click(seen);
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
