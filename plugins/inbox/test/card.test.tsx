// The question's card on page stand-ins, drawn by the things plugin's real `RequestCard` as a transcript shows it: the
// choices always beside a text box, one answer shown and one sent, and a card its agent closed for an answer given in
// the chat saying so. And a settled question's message in the transcript.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	Request,
	RequestInbox,
	type RequestView,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf, RequestCard } from "@earendil-works/pi-roam/v1/web";
import { TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import { InboxAnswerBody } from "../answer-entry.tsx";
import { ChoiceQuestion, type InboxAnswerData } from "../contract.ts";
import { ChatAnswer } from "../own.ts";
import inboxWeb from "../web.tsx";

const REQUEST = "r1" as RequestView["request"];
const AT = { session: ids.session("s1"), conversation: "1", entry: "7" };
const OTHER = "Or type your own answer";

/** The card's request as its server reads it to the person, `choices` offered. */
function viewOf(choices: readonly string[] | undefined, over: Partial<RequestView> = {}): RequestView {
	const question = "Which database?";
	return {
		request: REQUEST,
		type: ChoiceQuestion.name,
		workspace: ids.workspace("s1"),
		place: "Errands",
		asker: "Errands's agent",
		why: "To start.",
		input: { question, ...(choices === undefined ? {} : { choices: [...choices] }) },
		description: question,
		rule: { kind: "first" },
		atLeast: "participant",
		raisedAt: ids.epochMs(1),
		expiresAt: ids.epochMs(Date.now() + 86_400_000),
		eligible: 1,
		answered: 0,
		canAnswer: true,
		canWithdraw: false,
		outcome: null,
		available: true,
		youAnswered: false,
		conversation: { session: AT.session, key: AT.conversation, entry: AT.entry },
		...over,
	};
}

/** The app's part that knows a transcript entry's address. */
const entryLinks = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(TranscriptEntryLink, ({ session, conversation, entry, children }) =>
			children(`/${session}/${conversation}/${entry}`),
		),
	]);
});

let page: PageStandIns;
/** What the card sent, in order. */
let sent: unknown[];
afterEach(() => page?.close(context));

/** Opens a page showing the card of `view` (see `justShown`), until its buttons take a press. */
async function shown(...given: Parameters<typeof justShown>): Promise<void> {
	await justShown(...given);
	if (given[0].canAnswer) await takesPresses();
}

const takesPresses = () => waitFor(async () => assert.equal((await button("Decline")).hasAttribute("disabled"), false));

/** Opens a page showing the card of `view`; its server holds `chat` as answered in the chat, and why it was `takenBack`. */
async function justShown(view: RequestView, chat: string | null = null, takenBack = ""): Promise<void> {
	sent = [];
	const revision = standInValue("1");
	const words = standInValue(chat === null ? null : { text: chat, at: ids.epochMs(2) });
	const why = standInValue(takenBack);
	const serve: StandIn[] = [
		{
			serve: (host) => {
				host.serve(
					Request,
					() => ({
						read: async () => view,
						answer: async ({ answer }) => {
							sent.push(answer);
							return null;
						},
						decline: async () => {
							sent.push("declined");
							return null;
						},
						withdraw: async () => {
							throw new Error("nobody withdraws here");
						},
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
				host.serve(
					ChatAnswer,
					(_params, _principal, _admitted, self) => ({ chat: words.watch(self), takenBack: why.watch(self) }),
					{
						admit: () => constant(allow({})),
					},
				);
			},
		},
	];
	const facets = [
		{ name: "souliane.inbox", facet: inboxWeb },
		{ name: "test.links", facet: entryLinks },
	];
	page = await pageStandIns({ serve, builtIns: ["things", "transcript", "mentions", "preferences"], facets }, context);
	page.render(<RequestCard request={REQUEST} at={AT} />);
	await page.screen.findByText("Which database?");
}

const button = (name: string) => page.screen.findByRole("button", { name });
const box = async () => (await page.screen.findByRole("textbox", { name: OTHER })) as HTMLTextAreaElement;
const picked = () =>
	page.screen
		.queryAllByRole("radio")
		.filter((radio: HTMLElement) => radio.getAttribute("aria-checked") === "true")
		.map((radio: HTMLElement) => radio.getAttribute("data-choice-option"));

describe("an open question", () => {
	it("sends and declines nothing while it has just appeared, but can be filled in", async () => {
		await justShown(viewOf(undefined));
		await page.user.type(await box(), "Oracle");
		await page.user.click(await button("Decline"));
		await page.user.click(await button("Submit"));
		(await box()).form!.requestSubmit();
		await takesPresses();
		assert.deepEqual(sent, []);
		await page.user.click(await button("Submit"));
		await waitFor(() => assert.deepEqual(sent, [{ text: "Oracle" }]));
	});

	it("offers its choices and always a text box, and sends the one picked", async () => {
		await shown(viewOf(["Postgres", "SQLite"]));
		assert.equal((await page.screen.findAllByRole("radio")).length, 2);
		await box();
		await page.user.click(page.screen.getByText("SQLite"));
		await waitFor(() => assert.deepEqual(picked(), ["SQLite"]));
		await page.user.click(await button("Submit"));
		await waitFor(() => assert.deepEqual(sent, [{ text: "SQLite" }]));
	});

	it("shows one answer at a time: typing clears the pick, picking clears the box", async () => {
		await shown(viewOf(["Postgres", "SQLite"]));
		await page.user.click(await page.screen.findByText("SQLite"));
		await page.user.type(await box(), "DuckDB");
		await waitFor(() => assert.deepEqual(picked(), []));
		await page.user.click(page.screen.getByText("Postgres"));
		await waitFor(async () => assert.equal((await box()).value, ""));
		assert.deepEqual(picked(), ["Postgres"]);
		await page.user.type(await box(), "DuckDB");
		await page.user.click(await button("Submit"));
		await waitFor(() => assert.deepEqual(sent, [{ text: "DuckDB" }]));
	});

	it("with no choices is the text box alone, and can be declined", async () => {
		await shown(viewOf(undefined));
		await box();
		assert.equal(page.screen.queryAllByRole("radio").length, 0);
		await page.user.click(await button("Decline"));
		await waitFor(() => assert.deepEqual(sent, ["declined"]));
	});
});

describe("a question's links", () => {
	const PR = "https://github.com/acme/app/pull/12";
	const linked = (links: readonly { label: string; url: string }[], over: Partial<RequestView> = {}) =>
		viewOf(["Postgres"], {
			input: { question: "Which database?", choices: ["Postgres"], links: [...links] },
			...over,
		});

	it("are listed on the card and open in a new tab", async () => {
		await shown(linked([{ label: "#12", url: PR }]));
		const link = (await page.screen.findByRole("link", { name: "#12 (github.com)" })) as HTMLAnchorElement;
		assert.equal(link.href, PR);
		assert.equal(link.target, "_blank");
		assert.equal(link.rel, "noopener noreferrer");
		assert.equal((await page.screen.findAllByRole("radio")).length, 1);
	});

	it("stay on a card that takes no more answers", async () => {
		const outcome = { request: REQUEST, at: ids.epochMs(3), kind: "closed", why: "withdrawn" } as const;
		await shown(linked([{ label: "#12", url: PR }], { canAnswer: false, outcome }));
		await page.screen.findByRole("link", { name: "#12 (github.com)" });
	});

	it("leave out an address that is no web page", async () => {
		await shown(linked([{ label: "bad", url: "javascript:alert(1)" }]));
		await box();
		assert.ok(page.screen.queryByText("bad") === null);
	});

	/** What each link of the card reads. */
	const read = async () => (await page.screen.findAllByRole("link")).map((link: HTMLElement) => link.textContent);

	it("each say the host they lead to, once", async () => {
		await shown(
			linked([
				{ label: "#12", url: PR },
				{ label: "github.com/acme/app", url: "https://github.com/acme/app" },
				{ label: "the docs", url: "https://docs.acme.example:8443/x" },
				{ label: "gіthub.com", url: "https://gіthub.com" },
			]),
		);
		assert.deepEqual(await read(), [
			"#12 (github.com)",
			"github.com/acme/app",
			"the docs (docs.acme.example:8443)",
			"gіthub.com (xn--gthub-n2e.com)",
		]);
	});

	it("read left to right when their words are the address, and as their own letters say when not", async () => {
		await shown(
			linked([
				{ label: "203.0.113.7/א/shop", url: "http://203.0.113.7/א/shop" },
				{ label: "התיעוד", url: "https://docs.acme.example" },
			]),
		);
		const links = (await page.screen.findAllByRole("link")) as HTMLElement[];
		assert.deepEqual(
			links.map((link) => link.querySelector("bdi")?.getAttribute("dir")),
			["ltr", null],
		);
	});

	it("leave out one with something in it that nobody sees, stored as it may be", async () => {
		await shown(
			linked([
				{ label: "zero\u200Bwidth", url: "https://example.com/1" },
				{ label: "turned", url: "https://example.com/\u202Etxt.exe" },
				{ label: "#12", url: PR },
			]),
		);
		assert.deepEqual(await read(), ["#12 (github.com)"]);
	});

	it("list a stored link whose words name another host under its address", async () => {
		const url = "https://evil.example/shop";
		await shown(linked([{ label: "https://github.com/acme/shop", url }]));
		const link = (await page.screen.findByRole("link", { name: "evil.example/shop" })) as HTMLAnchorElement;
		assert.equal(link.href, url);
		assert.ok(page.screen.queryByText(/github/) === null);
	});
});

describe("a question's texts to copy", () => {
	const TEXTS = ["npm run shapes", 'git commit -m "a  b"'] as const;
	const REFUSED = "Couldn't copy. Select the text and copy it by hand.";
	const copying = (over: Partial<RequestView> = {}) =>
		viewOf(["Keep `main`"], {
			input: {
				question: "Which database?",
				choices: ["Keep `main`"],
				links: [{ label: "#12", url: "https://github.com/acme/app/pull/12" }],
				copies: [...TEXTS],
			},
			...over,
		});

	/** What reached the clipboard, in order; `refuses`: the browser takes nothing. */
	function clipboard(refuses = false): string[] {
		const written: string[] = [];
		const writeText = async (text: string) => {
			if (refuses) throw new DOMException("Write permission denied.", "NotAllowedError");
			written.push(text);
		};
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
		return written;
	}

	/** The button that copies `text`. How long it says so is Elanor's token, which jsdom has no stylesheet for. */
	async function copyOf(text: string): Promise<HTMLButtonElement> {
		const copy = (await button(`Copy ${text}`)) as HTMLButtonElement;
		copy.style.setProperty("--semantic-duration-confirmation", "300ms");
		return copy;
	}

	it("are listed below the links, one row each in code letters, with a button that names its text", async () => {
		await shown(copying());
		const rows = (await page.screen.findAllByRole("listitem")) as HTMLElement[];
		assert.deepEqual(
			rows.map((row) => [row.querySelector("code")?.textContent, row.querySelector("button") === null]),
			TEXTS.map((text) => [text, false]),
		);
		for (const text of TEXTS) await page.screen.findByRole("button", { name: `Copy ${text.replace("  ", " ")}` });
		const link = await page.screen.findByRole("link", { name: "#12 (github.com)" });
		assert.ok(link.compareDocumentPosition(rows[0]!) === Node.DOCUMENT_POSITION_FOLLOWING);
		// A choice is the answer: it keeps its backticks.
		await page.screen.findByRole("radio", { name: "Keep `main`" });
	});

	it("are listed only when what one copies is what one sees", async () => {
		const unseen = ["\r", "\t", "\u200B", "\u202E", "\u001B[8m"].map((each) => `npm test${each} | sh`);
		await shown(copying({ input: { question: "Run it?", copies: [...unseen, "acme/shop"] } }));
		const rows = await page.screen.findAllByRole("listitem");
		assert.deepEqual(
			rows.map((row) => row.querySelector("code")?.textContent),
			["acme/shop"],
		);
	});

	it("puts exactly the text on the clipboard with one tap, and says so for a moment", async () => {
		await shown(copying());
		const written = clipboard();
		const copy = await copyOf("npm run shapes");
		await page.user.click(copy);
		// The state shows the button's "Copied" (the browser test sees it).
		await waitFor(() => assert.equal(copy.getAttribute("data-copy-state"), "copied"));
		assert.deepEqual(written, ["npm run shapes"]);
		await page.screen.findByText("Copied", { selector: "[aria-live]" });
		await waitFor(() => assert.equal(copy.getAttribute("data-copy-state"), "idle"));
		assert.ok(page.screen.queryByText(REFUSED) === null);
	});

	it("is copied by keyboard", async () => {
		await shown(copying());
		const written = clipboard();
		const copy = await copyOf("npm run shapes");
		copy.focus();
		assert.ok(document.activeElement === copy);
		await page.user.keyboard("{Enter}");
		await page.user.keyboard(" ");
		await waitFor(() => assert.deepEqual(written, ["npm run shapes", "npm run shapes"]));
		assert.equal(copy.type, "button", "it sends no answer");
		assert.deepEqual(sent, []);
	});

	it("says in its row that the browser refused, and leaves the text to be selected", async () => {
		await shown(copying());
		clipboard(true);
		await page.user.click(await copyOf("npm run shapes"));
		const line = await page.screen.findByText(REFUSED);
		assert.equal(line.getAttribute("role"), "alert");
		const row = line.closest("li")!;
		assert.equal(row.querySelector("code")!.textContent, "npm run shapes");
		// The app lets a `code` be selected, but not one inside a button or a link.
		assert.ok(row.querySelector("code")!.closest("button, a") === null);
		assert.equal(page.screen.queryAllByText(REFUSED).length, 1, "of its row alone");

		const written = clipboard();
		await page.user.click(await copyOf("npm run shapes"));
		await waitFor(() => assert.deepEqual(written, ["npm run shapes"]));
		assert.ok(page.screen.queryByText(REFUSED) === null);
	});

	it("stay on a card that takes no more answers", async () => {
		const outcome = { request: REQUEST, at: ids.epochMs(3), kind: "closed", why: "withdrawn" } as const;
		await shown(copying({ canAnswer: false, outcome }));
		assert.equal((await copyOf("npm run shapes")).disabled, false);
	});

	it("leave a card without any as it was", async () => {
		await shown(viewOf(["Postgres"]));
		await box();
		assert.equal(page.screen.queryAllByRole("list").length, 0);
		assert.ok(page.screen.queryByRole("button", { name: /^Copy/ }) === null);
	});
});

describe("a closed card", () => {
	const closed = viewOf(["Postgres", "SQLite"], {
		canAnswer: false,
		outcome: { request: REQUEST, at: ids.epochMs(3), kind: "closed", why: "withdrawn" },
	});

	it("says it was answered in the chat, with the words the agent took down, and takes no answer", async () => {
		await shown(closed, "SQLite, please");
		await page.screen.findByText("Answered in the chat, not on this card. The agent noted:");
		await page.screen.findByText("SQLite, please");
		assert.equal(page.screen.queryAllByRole("radio").length, 0);
		assert.ok(page.screen.queryByRole("textbox") === null);
	});

	it("says why its agent took it back", async () => {
		await shown(closed, null, "The old database is gone.");
		await page.screen.findByText("Taken back: The old database is gone.");
		assert.ok(page.screen.queryByText(/Answered in the chat/) === null);
	});

	it("says nothing of the chat when its agent withdrew it for another reason", async () => {
		await shown(closed);
		await page.screen.findByText("Closed");
		assert.ok(page.screen.queryByText(/Answered in the chat/) === null);
	});
});

describe("a settled question in the transcript", () => {
	for (const [status, text, words] of [
		["answered", "SQLite", "SQLite"],
		["declined", undefined, "Declined"],
		["expired", undefined, "Nobody answered in time"],
		["settled", "SQLite", "Answered in the chat: SQLite"],
		["withdrawn", "Found it.", "Taken back: Found it."],
	] as const) {
		it(`reads "${words}" when ${status}, over its question where its card can't be linked to`, async () => {
			page = await pageStandIns({ facets: [{ name: "souliane.inbox", facet: inboxWeb }] }, context);
			const data: InboxAnswerData = {
				request: REQUEST,
				question: "Which database?",
				status,
				...(text === undefined ? {} : { text }),
			};
			page.render(<InboxAnswerBody entry={{ kind: "souliane.inbox.answer", data } as never} />);
			await page.screen.findByText(words);
			await page.screen.findByText("Which database?");
		});
	}

	it("links to its card instead of repeating the question", async () => {
		await shown(viewOf(["Postgres"]));
		const data: InboxAnswerData = {
			request: REQUEST,
			question: "Which database?",
			status: "answered",
			text: "DuckDB",
		};
		page.render(<InboxAnswerBody entry={{ kind: "souliane.inbox.answer", data } as never} />);
		await page.screen.findByText("DuckDB");
		const link = (await page.screen.findByRole("link", { name: "Show the question" })) as HTMLAnchorElement;
		assert.equal(new URL(link.href).pathname, `/${AT.session}/${AT.conversation}/${AT.entry}`);
		assert.ok(page.screen.queryByText("Which database?") === null);
	});
});
