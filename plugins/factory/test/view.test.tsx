// The view of a factory: the preset's switch, what stands in the way, the Board and its tickets, and the Loops.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { waitFor, within } from "@testing-library/dom";
import { loop as ownLoop } from "../../loops/test/sample.ts";
import { codeOut } from "../code-stored.ts";
import { STATES } from "../engine/shapes.ts";
import { messages } from "../messages.ts";
import { controls, part, type Shown, type State, shown, state, VIEWER } from "./page-kit.tsx";
import { ago, item, loops, REQUEST, REVIEW, repository, run, SESSION, SETTINGS, TICKET, ticket } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

async function open(now: State, options?: Parameters<typeof shown>[1]): Promise<Shown> {
	on = await shown(now, options);
	await waitFor(() => assert.ok(document.querySelector("[data-factory-view]") !== null));
	return on;
}

const button = (name: string | RegExp) => on!.page.screen.findByRole("button", { name });
const press = async (name: string | RegExp) => on!.page.user.click(await button(name));
const lineTexts = (lane: string) =>
	[...part("lane", lane).querySelectorAll("[data-factory-item]")].map((line) => line.textContent);

describe("a factory without a repository", () => {
	const empty = () => state({ repositories: [], runs: [] });

	it("asks for one", async () => {
		await open(empty(), { own: [] });
		await waitFor(() => assert.equal(document.querySelectorAll("[data-factory-notice]").length, 1));
	});

	it("asks for none where somebody only uses loops of their own", async () => {
		const { page } = await open(empty(), { part: "loops", own: [ownLoop()] });
		await page.screen.findByText("Press review");
		await waitFor(() => assert.equal(document.querySelectorAll("[data-factory-notice]").length, 0));
	});
});

describe("the preset", () => {
	it("is one switch that sends the chosen one, and says what it does", async () => {
		const { page, sent } = await open(state({ preset: "off" }));
		await page.screen.findByText(/^Nothing new starts/);
		await press("Reviews only");
		await waitFor(() => assert.deepEqual(sent(), [["choosePreset", { preset: "reviews" }]]));
	});

	it("says so when the loops were switched one by one, and none is pressed", async () => {
		const { page } = await open(state({ preset: null }));
		await page.screen.findByText("Your own choice: The loops were switched one by one.");
		assert.equal(document.querySelectorAll('[data-factory-preset][aria-pressed="true"]').length, 0);
	});

	it("shows why a press was refused, and the old preset again", async () => {
		const { page } = await open(state(), { refuse: true });
		await press("Off");
		await waitFor(() => assert.ok(document.querySelector("[data-error-line]") !== null));
		assert.ok(page.screen.queryByText(/^Nothing new starts/) === null);
	});
});

describe("the head", () => {
	it("says in one sentence what goes on and what waits, also while work waits for something else", async () => {
		for (const [board, sentence] of [
			[[item(1, "building"), item(2, "reviewing"), item(3, "stuck")], "2 at work, 1 waits for you."],
			[[item(1, "found")], "None at work, nothing waits for you."],
		] as const) {
			const { page } = await open(state({ board: [...board] }));
			await page.screen.findByText(sentence);
			await page.close(context);
			on = undefined;
		}
	});
});

describe("a reader who may only look", () => {
	it("sees the state and no control but the two parts, the folded lane and the links", async () => {
		const board = [item(12, "asked-to-merge", { request: REQUEST, building: SESSION }), item(9, "merged")];
		const { page } = await open(state({ board }), { ticks: VIEWER });
		await page.screen.findByText("Working", { selector: "[data-factory-preset]" });
		assert.deepEqual(controls(part("view", "board")), ["More about acme/shop #12", "Done 1"]);
		await page.user.click(await page.screen.findByRole("tab", { name: "Loops" }));
		await waitFor(() => assert.equal(part("loop", "code").textContent?.includes("On"), true));
		assert.deepEqual(controls(part("view", "loops")), []);
	});
});

describe("what stands in the way", () => {
	it("a missing folder, with the way to the settings", async () => {
		const { page } = await open(state({ settings: { ...SETTINGS, location: null } }));
		await page.screen.findByText(/Choose the machine and the folder for the clones/);
		const link = (await page.screen.findByRole("link", { name: "Open the settings" })) as HTMLAnchorElement;
		assert.match(link.href, /settings/);
	});

	it("settings from before, with the way to them, for who may take them over", async () => {
		const before = { code: codeOut({ settings: { agents: 5 }, loops: {} }), at: ago(3) };
		const { page } = await open(state({ before }));
		await page.screen.findByText(/Settings from before are here/);
		const link = (await page.screen.findByRole("link", { name: "Open the settings" })) as HTMLAnchorElement;
		assert.match(link.href, /settings/);
	});

	it("no repository yet", async () => {
		const { page } = await open(state({ repositories: [], runs: [] }));
		await page.screen.findByText(/No repository is on the list yet/);
		assert.ok(page.screen.queryByRole("button", { name: "Write a ticket" }) === null);
	});

	it("a failed check, checked again by a press", async () => {
		const failure = { text: "Nobody is signed in to GitHub on this machine.", at: ago(1), retry: false };
		const { page, sent } = await open(state({ repositories: [repository("acme/shop", { failure })] }));
		await page.screen.findByText(
			"acme/shop: Nobody is signed in to GitHub on this machine. Fix this, then press Check again.",
		);
		await press("Check again");
		await waitFor(() => assert.deepEqual(sent(), [["checkRepository", { repository: "acme/shop" }]]));
	});

	it("a warning with its link, and never an address that is no web page", async () => {
		const warnings = [
			{ text: "main of acme/shop isn't protected.", url: "https://github.com/acme/shop/settings/branches" },
			{ text: "Something else.", url: "javascript:alert(1)" },
		];
		const { page } = await open(state({ repositories: [repository("acme/shop", { warnings })] }));
		await press(/^2 warnings about your repositories/);
		await page.screen.findByText(/^main of acme\/shop isn't protected\./);
		const links = (await page.screen.findAllByRole("link", { name: "Open on GitHub" })) as HTMLAnchorElement[];
		assert.deepEqual(
			links.map(({ href }) => href),
			["https://github.com/acme/shop/settings/branches"],
		);
	});

	it("a used-up allowance once, with the time it goes on", async () => {
		const at = new Date();
		at.setHours(23, 59, 0, 0);
		const pause = { text: "The allowance is used up.", until: ids.epochMs(at.getTime()) };
		const { page } = await open(state({ pause }));
		await page.screen.findByText(/^The allowance is used up\. It goes on at 11:59\sPM\.$/);
	});

	it("the same failure of several loops and repositories once", async () => {
		const failure = { text: "The machine can't be reached.", at: ago(1), retry: true };
		const runs = ["acme/shop", "acme/search"].flatMap((name) =>
			["code", "review"].map((loop) => run(loop, { repository: name, failure })),
		);
		await open(state({ runs, repositories: [repository(), repository("acme/search")] }));
		const notices = [...document.querySelectorAll("[data-factory-notice]")].map((notice) => notice.textContent);
		assert.deepEqual(notices, [
			"Coding, Reviewing: The machine can't be reached. The factory tries again by itself.",
		]);
	});

	it("every warning behind one line", async () => {
		const names = Array.from({ length: 30 }, (_, index) => `acme/part-${index}`);
		await open(
			state({
				repositories: names.map((name) =>
					repository(name, { warnings: [{ text: `main of ${name} isn't protected.` }] }),
				),
			}),
		);
		const notices = () => [...document.querySelectorAll("[data-factory-notice]")].map((notice) => notice.textContent);
		assert.equal(notices().length, 1);
		assert.ok(!notices()[0]?.includes("isn't protected"));
		await press(/^30 warnings about your repositories/);
		await waitFor(() => assert.equal(notices()[0]?.match(/isn't protected/g)?.length, 30));
	});

	it("what holds for all repositories once, the machine's with its details behind it", async () => {
		const machine = {
			text: "The agents work as you on this machine.",
			details: ["They can reach 7 other services."],
		};
		const warnings = [{ text: "No model is chosen for the agents." }];
		await open(
			state({ repositories: ["acme/shop", "acme/blog"].map((name) => repository(name, { warnings, machine })) }),
		);
		// What opens ends in a character that nobody sees.
		const notices = () =>
			[...document.querySelectorAll("[data-factory-notice]")].map((each) =>
				each.textContent.replaceAll("\u2060", ""),
			);
		assert.deepEqual(notices(), [machine.text, "1 warning about your repositories"]);
		await press(/^The agents work as you/);
		await waitFor(() => assert.match(notices()[0] ?? "", /7 other services/));
		await press(/^1 warning about/);
		await waitFor(() => assert.match(notices()[1] ?? "", /repositoriesNo model is chosen for the agents\./));
	});

	it("that no model is chosen, when somebody switches the loops on, with the way to the settings", async () => {
		const first = "Choose a model first, in the settings: the agents can't work without one.";
		await open(state({ preset: "off" }), { refuse: () => true, refusal: messages.message("modelFirst") });
		await press("Working");
		await on!.page.screen.findByText(first);
		const way = await on!.page.screen.findByRole("link", { name: "Open the settings" });
		assert.match(way.getAttribute("href") ?? "", /\/settings$/);
	});

	it("a failure without the ids a person can do nothing with", async () => {
		const text = "The session (01a2997d-f4e6-76e9-bcd1-d7908ac43381) couldn't start.";
		await open(state({ runs: [run("code", { failure: { text, at: ago(1), retry: true } })] }));
		assert.equal(
			document.querySelector("[data-factory-notice]")?.textContent,
			"Coding: acme/shop: The session couldn't start. The factory tries again by itself.",
		);
	});
});

describe("the Board", () => {
	it("says what will show up here while it is empty", async () => {
		const { page } = await open(state());
		await page.screen.findByText(/Write a ticket, or label an issue "factory"/);
	});

	it("says that it looks until the first look is done, never that nothing is there", async () => {
		const unseen = { lastRunAt: null, running: true };
		const { page, set } = await open(state({ runs: [run("code", unseen), run("review"), run("ship")] }));
		await page.screen.findByText("Looking at GitHub…");
		assert.ok(page.screen.queryByText("Nothing here yet") === null);
		set({ runs: [run("code"), run("review"), run("ship")] });
		await page.screen.findByText("Nothing here yet");
	});

	it("leads to the settings, also a person who may only read them", async () => {
		const { page } = await open(state(), { ticks: VIEWER });
		const link = (await page.screen.findByRole("link", { name: "Settings" })) as HTMLAnchorElement;
		assert.match(link.href, /settings/);
	});

	it("says how to begin while every loop is off", async () => {
		const { page } = await open(state({ loops: loops([]), preset: "off" }));
		await page.screen.findByText(/All loops are off: pick what runs above to begin/);
	});

	it("puts every state in its lane, with a sentence of its own, and folds what is done", async (t) => {
		await open(state({ board: STATES.map((each, index) => item(index + 1, each, { since: ago(index) })) }));
		const before = Object.fromEntries(["you", "working", "github", "done"].map((lane) => [lane, lineTexts(lane)]));
		await press(/^Done \d/);
		await waitFor(() => assert.notEqual(lineTexts("done").length, 0));
		t.assert.snapshot({ before, done: lineTexts("done") });
	});

	it("shows the engine's sentence, and links to GitHub and the session", async () => {
		const { page } = await open(state({ board: [item(12, "fixing", { note: "Round 2 of 3.", building: SESSION })] }));
		await page.screen.findByText("Round 2 of 3.");
		assert.match(part("way-at", "3").textContent, /^Repairing · step 3 of 5$/);
		const github = (await page.screen.findByRole("link", { name: "On GitHub: acme/shop #12" })) as HTMLAnchorElement;
		assert.equal(github.href, "https://github.com/acme/shop/pull/12");
		assert.equal(github.target, "_blank");
		const session = (await page.screen.findByRole("link", {
			name: "Built here: acme/shop #12",
		})) as HTMLAnchorElement;
		assert.match(session.href, new RegExp(SESSION));
	});

	it("marks what is stuck, with why, the way to the session and the question", async () => {
		const note = "Two tries didn't solve it: a test of the basket still fails.";
		const { page } = await open(state({ board: [item(12, "stuck", { note, building: SESSION, request: REQUEST })] }));
		assert.equal((await page.screen.findAllByText("Stuck")).length, 2, "as a mark, and as its place on the way");
		await page.screen.findByText(note);
		await press("More about acme/shop #12");
		await page.screen.findByRole("menuitem", { name: "Built here: acme/shop #12" });
		await page.user.keyboard("{Escape}");
		await page.screen.findByRole("button", { name: "Answer: acme/shop #12" });
	});

	it("leads into the session whose agent asks, in the lane of what waits for a person", async () => {
		const { page } = await open(state({ board: [item(12, "building", { waits: "answer", building: SESSION })] }));
		assert.ok(
			part("lane", "you").contains(await page.screen.findByText("The agent asks you something in its session.")),
		);
		const link = (await page.screen.findByRole("link", {
			name: "Answer in the session: acme/shop #12",
		})) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(SESSION));
	});

	it("links the session that built it and its newest review, each by its name", async () => {
		const { page } = await open(state({ board: [item(12, "proposed", { building: SESSION, review: REVIEW })] }));
		const change = (await page.screen.findByRole("link", {
			name: "See the change: acme/shop #12",
		})) as HTMLAnchorElement;
		await press("More about acme/shop #12");
		const inMore = (name: string) => page.screen.findByRole("menuitem", { name }) as Promise<HTMLAnchorElement>;
		const built = await inMore("Built here: acme/shop #12");
		const review = await inMore("Review: acme/shop #12");
		assert.match(built.href, new RegExp(SESSION));
		assert.match(change.href, new RegExp(`${SESSION}.*~side/pi\\.vcs\\.changes`));
		assert.match(review.href, new RegExp(REVIEW));
	});

	it("leads to the review's session when that one asks", async () => {
		const asks = { waits: "answer", building: SESSION, review: REVIEW } as const;
		const { page } = await open(state({ board: [item(12, "reviewing", asks)] }));
		const link = (await page.screen.findByRole("link", {
			name: "Answer in the session: acme/shop #12",
		})) as HTMLAnchorElement;
		assert.match(link.href, new RegExp(REVIEW));
	});

	it("says why a line stands still", async () => {
		const waits = ["place", "off", "busy"] as const;
		await open(
			state({
				board: waits.map((why, index) =>
					item(index + 1, "found", {
						waits: why,
						busy: why === "busy" ? "1.2 GB of disk free" : null,
						since: ago(index),
					}),
				),
			}),
		);
		const said = lineTexts("github").map((text) => text?.replace(/^.*Change \d/, "").replace(/Review next.*$/, ""));
		assert.deepEqual(said, [
			"Waits for a free agent.",
			"Its loop is off: switch it on, and this goes on.",
			"The machine is busy (1.2 GB of disk free): this goes on when there is room.",
		]);
	});

	it("tells of finished work what it cost and what is left, and links no session that is gone", async () => {
		const leftovers = "Its folder is kept: it has commits that are on no remote.";
		const { page } = await open(state({ board: [item(12, "merged", { cost: 1.843, leftovers })] }));
		await press("Done 1");
		await page.screen.findByText("Merged. Cost $1.84.");
		await page.screen.findByText(leftovers);
		assert.deepEqual(
			[...part("lane", "done").querySelectorAll("a")].map((link) => link.textContent),
			["GitHub"],
		);
	});

	it("shows a long title whole", async () => {
		const title = `Checkout ${"forgets the address and ".repeat(20)}fails`;
		const { page } = await open(state({ board: [item(12, "found", { title })] }));
		await page.screen.findByText(title);
	});

	it("shows 200 lines", async () => {
		await open(state({ board: Array.from({ length: 200 }, (_, index) => item(index + 1, "found")) }));
		await waitFor(() => assert.equal(lineTexts("github").length, 200));
	});

	it("keeps a ticket's repositories together in the lane of the most urgent one", async () => {
		const own = { ticket: TICKET, kind: "ticket" } as const;
		const board = [
			item(1, "building", { ...own, key: "ticket:t1", repository: "acme/shop", number: null, url: null }),
			item(7, "asked-to-merge", { ...own, key: "ticket:t1", repository: "acme/search", request: REQUEST }),
			item(3, "merged", { ...own, key: "ticket:t1", repository: "acme/emails" }),
		];
		const { page, sent } = await open(state({ board, tickets: [ticket()] }));
		const group = part("ticket", TICKET);
		assert.ok(part("lane", "you").contains(group));
		await page.screen.findByText("1 of 3 repositories done");
		assert.deepEqual(
			[...group.querySelectorAll("[data-factory-item]")].map((line) => line.getAttribute("data-factory-item")),
			["acme/search ticket:t1", "acme/shop ticket:t1"],
		);
		await press("Finished (1)");
		await waitFor(() => assert.equal(group.querySelectorAll("[data-factory-item]").length, 3));
		await page.user.click(within(group).getByRole("button", { name: "Stop this ticket" }));
		await page.screen.findByText(/Pull requests that are open stay open/);
		await page.user.click(page.screen.getAllByRole("button", { name: "Stop this ticket" }).at(-1)!);
		await waitFor(() => assert.deepEqual(sent(), [["closeTicket", { ticket: TICKET }]]));
	});
});

describe("a new ticket", () => {
	const repositories = [repository(), repository("acme/search"), repository("acme/stock", { public: false })];
	const write = async (title: string, text: string) => {
		await press("Write a ticket");
		const { page } = on!;
		await page.user.type(await page.screen.findByRole("textbox", { name: "What should be different?" }), title);
		await page.user.type(page.screen.getByRole("textbox", { name: /^What to do, and how/ }), text);
	};

	it("goes to all public repositories at once", async () => {
		const { page, sent } = await open(state({ repositories }));
		await write("Move to Python 3.14", "The tests pass on it.");
		assert.equal(((await button("Start")) as HTMLButtonElement).disabled, true, "nothing is chosen yet");
		await page.user.click(page.screen.getByText("All public ones (2)"));
		await page.screen.findByText("Starts in 2 repositories, 2 at a time.");
		await press("Start");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["createTicket", { title: "Move to Python 3.14", text: "The tests pass on it.", repositories: "public" }],
			]),
		);
		await waitFor(() => assert.ok(document.querySelector("[data-factory-new-ticket]") === null, "the sheet closed"));
	});

	it("goes to the chosen repositories", async () => {
		const { page, sent } = await open(state({ repositories }));
		await write("A", "B");
		await page.user.click(page.screen.getByText("acme/stock"));
		await press("Start");
		await waitFor(() =>
			assert.deepEqual(sent(), [["createTicket", { title: "A", text: "B", repositories: ["acme/stock"] }]]),
		);
	});

	it("may be built as it is, where tickets are looked at first", async () => {
		const { page, sent } = await open(state({ settings: { ...SETTINGS, check: true } }));
		await write("A", "B");
		await page.user.click(page.screen.getByText("Build it as it is, without a look at it first"));
		await press("Start");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["createTicket", { title: "A", text: "B", repositories: ["acme/shop"], asItIs: true }],
			]),
		);
	});

	it("asks for no repository when there is one, and says that coding is off", async () => {
		const { page, sent } = await open(state({ loops: loops(["review"]), preset: "reviews" }));
		await write("A", "B");
		await page.screen.findByText("Coding is off, so this waits until you switch it on.");
		await press("Start");
		await waitFor(() =>
			assert.deepEqual(sent(), [["createTicket", { title: "A", text: "B", repositories: ["acme/shop"] }]]),
		);
	});

	it("keeps what was typed when it is refused", async () => {
		await open(state(), { refuse: true });
		await write("A", "B");
		await press("Start");
		await waitFor(() => assert.ok(document.querySelector("[data-factory-new-ticket] [data-error-line]") !== null));
		assert.equal(
			((await on!.page.screen.findByRole("textbox", { name: "What should be different?" })) as HTMLInputElement)
				.value,
			"A",
		);
	});
});

describe("the Loops", () => {
	it("tell their runs in words, and what they did", async (t) => {
		const runs = [
			run("code", { did: ["Started on #14.", "Opened #21."] }),
			run("review", { lastRunAt: ago(130), nextRunAt: ago(-120) }),
			run("ship", { lastRunAt: null, nextRunAt: null }),
		];
		await open(state({ runs, loops: loops(["code", "review"]), preset: null }), { part: "loops" });
		t.assert.snapshot(
			["code", "review", "ship"].map((loop) =>
				[...part("loop", loop).querySelectorAll("p, li li, [data-factory-run] li")].map((each) => each.textContent),
			),
		);
	});

	it("are switched one by one, and run by a press", async () => {
		const { page, sent } = await open(state(), { part: "loops" });
		await page.user.click(within(part("loop", "ship")).getByRole("switch"));
		await press("Run now: Coding");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["switchLoop", { loop: "ship", on: false }],
				["runNow", { loop: "code" }],
			]),
		);
	});

	it("say why one failed and what to do", async () => {
		const failure = { text: 'Nobody is signed in to GitHub: run "gh auth login" there.', at: ago(1), retry: false };
		await open(state({ runs: [run("code", { failure }), run("review"), run("ship")] }), { part: "loops" });
		assert.match(
			part("loop", "code").textContent ?? "",
			/run "gh auth login" there\. Fix this, then press Run now\./,
		);
	});

	it("show of many repositories the failed ones, and the others at a press", async () => {
		const failure = { text: "GitHub didn't answer in time.", at: ago(1), retry: true };
		const names = Array.from({ length: 12 }, (_, index) => `acme/part-${index}`);
		await open(
			state({
				repositories: names.map((name) => repository(name)),
				runs: names.map((name, index) => run("code", { repository: name, failure: index === 4 ? failure : null })),
			}),
			{ part: "loops" },
		);
		const listed = () => part("loop", "code").querySelectorAll("[data-factory-run]").length;
		assert.equal(listed(), 1);
		assert.match(part("loop", "code").textContent ?? "", /1 of 12 repositories failed; the others went on\./);
		await press("How it went in 11 repositories");
		await waitFor(() => assert.equal(listed(), 12));
	});
});
