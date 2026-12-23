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

/** Opens the question of a line on the Board; what was answered goes to `answers`. */
async function asked(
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

	it("leads to no session that is gone", async () => {
		const input = question().input as Static<typeof FactoryQuestion.input>;
		const { page } = await asked(question({ input: { ...input, session: SESSION } }), [], []);
		await page.screen.findByRole("link", { name: "The pull request" });
		assert.ok(page.screen.queryByRole("link", { name: "See the change" }) === null);
	});
});
