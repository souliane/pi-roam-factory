// A question's card: its text, links and a button per choice; from a line of the Board it opens right there.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	Request,
	RequestInbox,
	type RequestView,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { FactoryQuestion } from "../question.ts";
import { type Shown, shown, state, THING } from "./page-kit.tsx";
import { item, REQUEST, SEEN, SESSION } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const TEXT = 'Merge acme/shop #12, "Remember the address"? Checks are green, and a separate agent found nothing.';

function question(over: Partial<RequestView> = {}): RequestView {
	return {
		request: REQUEST,
		type: FactoryQuestion.name,
		workspace: ids.workspace("pi"),
		place: "Shop",
		asker: "Factory",
		why: "",
		input: {
			card: "merge",
			repository: "acme/shop",
			text: TEXT,
			choices: ["Merge", "Not now"],
			links: [{ label: "The pull request", url: "https://github.com/acme/shop/pull/12" }],
		},
		description: TEXT,
		rule: { kind: "first" },
		atLeast: "editor",
		raisedAt: ids.epochMs(1),
		expiresAt: ids.epochMs(Date.now() + 86_400_000),
		eligible: 1,
		answered: 0,
		canAnswer: true,
		canWithdraw: false,
		outcome: null,
		available: true,
		youAnswered: false,
		...over,
	};
}

const buttons = () => [
	...document.querySelectorAll<HTMLButtonElement>("[data-factory-question] button:not([type=submit])"),
];
const takePresses = () => waitFor(() => assert.ok(buttons().every((each) => !each.disabled)));

/** Opens the question of a line on the Board, until its buttons take a press; what was answered goes to `answers`. */
async function asked(...given: Parameters<typeof justAsked>): Promise<Shown> {
	const shownNow = await justAsked(...given);
	await takePresses();
	return shownNow;
}

async function justAsked(
	view: RequestView,
	answers: unknown[] = [],
	sessions = [SESSION],
	outdated = false,
): Promise<Shown> {
	const revision = standInValue("1");
	const serve: StandIn = {
		serve: (host) => {
			host.serve(
				Request,
				() => ({
					read: async () => view,
					answer: async ({ answer }) => {
						answers.push(answer);
						return null as never;
					},
					decline: async () => null as never,
					withdraw: async () => null as never,
				}),
				{ admit: () => constant(allow({ granted: ["view", "respond"] })) },
			);
			host.serve(
				RequestInbox,
				(_params, _principal, _admitted, self) => ({
					revision: revision.watch(self),
					count: async () => 1,
					page: async () => ({ rows: [view] }),
					actionablePage: async () => ({ rows: [view] }),
				}),
				{ admit: () => constant(allow({})) },
			);
		},
	};
	on = await shown(state({ board: [item(12, "asked-to-merge", { request: REQUEST, outdated })] }), {
		serve: [serve],
		sessions,
	});
	const { page } = on;
	await page.user.click(await page.screen.findByRole("button", { name: "Answer: acme/shop #12" }));
	await page.screen.findByText(TEXT);
	return on;
}

describe("a question", () => {
	it("opens from its line with its link, and sends the choice pressed", async () => {
		const answers: unknown[] = [];
		const { page } = await asked(question(), answers);
		const link = (await page.screen.findByRole("link", { name: "The pull request" })) as HTMLAnchorElement;
		assert.equal(link.href, "https://github.com/acme/shop/pull/12");
		await page.user.click(await page.screen.findByRole("button", { name: "Not now" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Not now" }]));
	});

	it("takes no press while it has just appeared, but words, and keeps no press for later", async () => {
		const answers: unknown[] = [];
		const { page } = await justAsked(question(), answers);
		const field = await page.screen.findByRole("textbox", { name: LABEL });
		assert.deepEqual(
			buttons().map(({ disabled }) => disabled),
			[true, true],
		);
		for (const each of buttons()) await page.user.click(each);
		await page.user.type(field, "ok");
		await takePresses();
		assert.deepEqual(answers, []);
		assert.equal((field as HTMLTextAreaElement).value, "ok");
	});

	it("says on its button which one it merges, and sends the choice alone", async () => {
		const answers: unknown[] = [];
		const { page } = await asked(question({ input: numbered("merge", ["Merge", "Not now"]) }), answers);
		await page.user.click(await page.screen.findByRole("button", { name: "Merge #12" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Merge" }]));
	});

	it("names no number on a button that merges nothing", async () => {
		await asked(question({ input: numbered("stuck", ["Try again", "Leave it"]) }));
		assert.deepEqual(
			buttons().map(({ textContent }) => textContent),
			["Try again", "Leave it"],
		);
	});

	it("shows what follows the question as plain text with its line breaks", async () => {
		const words = "They wrote:\n\n<b>Hello</b> **you**\n# not a heading";
		const { page } = await asked(
			question({ input: { ...(question().input as object), text: `${TEXT}\n\n${words}` } as never }),
		);
		assert.equal(document.querySelector("[data-factory-words]")?.textContent, words);
		assert.equal((await page.screen.findAllByText(TEXT)).length, 1);
	});

	it("offers no button once it is settled, and says what was answered", async () => {
		const { page } = await asked(
			question({
				canAnswer: false,
				youAnswered: true,
				yourAnswer: { choice: "Merge" },
				outcome: { request: REQUEST, at: ids.epochMs(3), kind: "resolved", result: { choice: "Merge" } },
			}),
		);
		await page.screen.findByText("Your answer: Merge");
		assert.ok(page.screen.queryByRole("button", { name: "Not now" }) === null);
	});

	it("shows what the change looks like, and leads to it while its session is there", async () => {
		const input = question().input as Static<typeof FactoryQuestion.input>;
		const { page } = await asked(question({ input: { ...input, factory: THING, session: SESSION, seen: [SEEN] } }));
		await page.screen.findByText("/basket, 390 px wide");
		await waitFor(() => assert.equal(document.querySelectorAll("[data-factory-seen] img").length, 2));
		const loaded = new Set(on!.sent().map(([, args]) => JSON.stringify(args)));
		assert.deepEqual([...loaded], ['{"picture":"before"}', '{"picture":"after"}']);
		const change = await page.screen.findByRole("link", { name: "See the change" });
		assert.match(change.getAttribute("href")!, new RegExp(`${SESSION}.*pi\\.vcs\\.changes`));
	});

	for (const [when, outdated, outcome, says] of [
		["while it is open", true, null, 1],
		["not while the text is the same", false, null, 0],
		["not once it is over", true, { request: REQUEST, at: ids.epochMs(3), kind: "closed", why: "withdrawn" }, 0],
	] as const)
		it(`says that a stranger's text has changed since: ${when}`, async () => {
			const own = question().input as Static<typeof FactoryQuestion.input>;
			const input = { ...own, card: "outsider", factory: THING } as const;
			const { page } = await asked(question({ input, outcome }), [], [SESSION], outdated);
			await page.screen.findByRole("link", { name: "The pull request" });
			await waitFor(() =>
				assert.equal(page.screen.queryAllByText(/^Its author changed this after you were asked/).length, says),
			);
		});

	for (const [when, line, says] of [
		// A repair begins while the card is open.
		["while the work is elsewhere", { state: "fixing" }, 1],
		["not while it asks to merge", {}, 0],
	] as const)
		it(`says that neither button of a card to merge counts ${when}`, async () => {
			const input = { ...(question().input as object), factory: THING };
			const { page, set } = await asked(question({ input: input as never }));
			await page.screen.findByRole("link", { name: "The pull request" });
			set({ board: [item(12, "asked-to-merge", { request: REQUEST, ...line })] });
			await waitFor(() => assert.equal(page.screen.queryAllByText(/neither button counts now/).length, says));
		});

	it("leads to no session that is gone", async () => {
		const input = question().input as Static<typeof FactoryQuestion.input>;
		const { page } = await asked(question({ input: { ...input, session: SESSION } }), [], []);
		await page.screen.findByRole("link", { name: "The pull request" });
		assert.ok(page.screen.queryByRole("link", { name: "See the change" }) === null);
	});
});

/** A card as the engine asks it: its link names the work. */
function numbered(card: string, choices: readonly string[]): RequestView["input"] {
	const links = [{ label: "acme/shop #12", url: "https://github.com/acme/shop/pull/12" }];
	return { ...(question().input as object), card, choices, links } as never;
}

const LABEL = "Or say it in your own words";
const WORDS = "Round the total up.\nAnd say so below it.";

/** The card of `card`, with `answers` taking what is sent, and `words` typed into its field. */
async function typed(
	words: string,
	answers: unknown[],
	card = "merge",
	choices = ["Merge", "Not now"],
	wordsDecide = true,
) {
	const input = { ...(question().input as object), card, choices, wordsDecide };
	const { page } = await asked(question({ input: input as never }), answers);
	const field = await page.screen.findByRole("textbox", { name: LABEL });
	if (words !== "") await page.user.type(field, words);
	return { page, field, send: () => page.screen.findByRole("button", { name: "Send" }) };
}

describe("a question takes own words", () => {
	it("under its choices, and sends them alone, whole", async () => {
		const answers: unknown[] = [];
		const { page, field, send } = await typed(`  ${WORDS}  `, answers);
		const choice = await page.screen.findByRole("button", { name: "Not now" });
		const inOrder = [...document.querySelectorAll("[data-factory-question] :is(button, textarea)")];
		assert.ok(inOrder.indexOf(choice) < inOrder.indexOf(field));
		await page.screen.findByText("Sent without a button, your words say what to change first. Words never merge.");

		await page.user.click(await send());

		await waitFor(() => assert.deepEqual(answers, [{ words: WORDS }]));
	});

	it("with a button, which decides while they go along", async () => {
		const answers: unknown[] = [];
		const { page } = await typed(WORDS, answers);
		await page.user.click(await page.screen.findByRole("button", { name: "Not now" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Not now", words: WORDS }]));
	});

	it("and holds back what would let nobody read them, says why, and lets it go once the field is clear", async () => {
		const answers: unknown[] = [];
		const { page, field } = await typed("But round it up", answers);
		const merge = () => page.screen.getByRole("button", { name: "Merge" });
		const why = "With words in the field, “Merge” can't be pressed: nobody would read them. Clear the field first.";
		await page.screen.findByText(why);
		assert.equal(merge().hasAttribute("disabled"), true);
		assert.equal(page.screen.getByRole("button", { name: "Not now" }).hasAttribute("disabled"), false);

		await page.user.clear(field);
		await page.user.type(field, "ok");

		assert.ok(page.screen.queryByText(why) === null);
		await page.user.click(merge());
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Merge" }]));
	});

	it("and holds back both buttons of a setup that would drop them", async () => {
		const { page } = await typed("Use SQLite", [], "stuck", [
			"Let an agent repair it",
			"Try again",
			"Start without it",
		]);
		await page.screen.findByText(/^With words in the field, “Try again” and “Start without it” can't be pressed/);
		assert.deepEqual(
			buttons().map(({ disabled }) => disabled),
			[false, true, true],
		);
	});

	it("but not on a card with one choice, where they could change nothing", async () => {
		const answers: unknown[] = [];
		const { page } = await asked(question({ input: numbered("stuck", ["I know"]) }), answers);
		assert.ok(page.screen.queryByRole("textbox", { name: LABEL }) === null);
		await page.user.click(await page.screen.findByRole("button", { name: "I know" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "I know" }]));
	});
	it("nor on the one that asks whether the factory may do more, whose yes would be lost with them", async () => {
		const input = { ...(question().input as object), card: "outsider", choices: ["Yes", "No"] };
		const { page } = await asked(question({ input: input as never }));
		assert.deepEqual(
			buttons().map((each) => each.textContent),
			["Yes", "No"],
		);
		assert.ok(page.screen.queryByRole("textbox") === null);
	});

	it("and leaves a nod beside a button out", async () => {
		const answers: unknown[] = [];
		const { page } = await typed("ok", answers);
		await page.user.click(await page.screen.findByRole("button", { name: "Not now" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Not now" }]));
	});

	it("and sends nothing while there is nothing but blanks", async () => {
		const answers: unknown[] = [];
		const { send } = await typed("   ", answers);
		assert.equal((await send()).hasAttribute("disabled"), true);
	});

	for (const [card, choices, words, says] of [
		["merge", ["Merge", "Not now"], "yes", /To merge, press Merge/],
		["merge", ["Merge", "Not now"], "Merge", /To merge, press Merge/],
		["stuck", ["Try again", "Leave it"], "no", /Press a button, or say what you want/],
	] as const)
		it(`says that “${words}” isn't enough to the card “${card}”, until more is written`, async () => {
			const answers: unknown[] = [];
			const { page, field, send } = await typed(words, answers, card, [...choices]);
			await page.user.click(await send());
			await page.screen.findByText(says);
			assert.deepEqual(answers, []);

			await page.user.type(field, " for the newer head");

			await waitFor(() => assert.ok(page.screen.queryByText(says) === null));
		});

	it("and takes what stands on its button for that button, not for a wish", async () => {
		const answers: unknown[] = [];
		const { page } = await asked(question({ input: numbered("merge", ["Merge", "Not now"]) }), answers);
		await page.user.type(await page.screen.findByRole("textbox", { name: LABEL }), "merge #12");
		await page.user.click(await page.screen.findByRole("button", { name: "Send" }));
		await page.screen.findByText(/To merge, press Merge/);
		assert.deepEqual(answers, []);
	});

	it("and sends none without a button about a stranger's text", async () => {
		const answers: unknown[] = [];
		const { page, send } = await typed("No, that is spam", answers, "outsider", ["Yes, go ahead", "No"]);
		await page.screen.findByText("Your words go along with Yes or No.");

		await page.user.click(await send());

		await page.screen.findByText("Press Yes or No; your words go along.");
		assert.deepEqual(answers, []);
		await page.user.click(await page.screen.findByRole("button", { name: "No" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "No", words: "No, that is spam" }]));
	});

	it("and sends none without a button about a stranger's stuck work", async () => {
		const answers: unknown[] = [];
		const { page, send } = await typed("No thanks", answers, "stuck", ["Try again", "Leave it"], false);
		await page.screen.findByText("Your words go along with the button you press.");

		await page.user.click(await send());

		await page.screen.findByText("Press a button; your words go along.");
		assert.deepEqual(answers, []);
		await page.user.click(await page.screen.findByRole("button", { name: "Leave it" }));
		await waitFor(() => assert.deepEqual(answers, [{ choice: "Leave it", words: "No thanks" }]));
	});

	for (const [card, choices, says] of [
		["stuck", ["Try again", "Leave it"], "are a yes, and an agent goes by them."],
		["stuck", ["I told its author", "Leave it"], "have an agent review it again, by them."],
	] as const)
		it(`and tells what words alone do on the card with “${choices[0]}”`, async () => {
			const { page } = await typed("", [], card, [...choices]);
			await page.screen.findByText(`Sent without a button, your words ${says}`);
		});

	it("and shows them with the answer once it is settled, without a field", async () => {
		const result = { choice: "Not now", words: WORDS };
		const { page } = await asked(
			question({
				canAnswer: false,
				youAnswered: true,
				yourAnswer: result,
				outcome: { request: REQUEST, at: ids.epochMs(3), kind: "resolved", result },
			}),
		);
		await page.screen.findByText(`Your answer: Not now — ${WORDS}`, { normalizer: (text) => text });
		assert.ok(page.screen.queryByRole("textbox", { name: LABEL }) === null);
	});
});
