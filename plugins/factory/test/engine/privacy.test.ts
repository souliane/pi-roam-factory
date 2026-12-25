// Nothing private and no weakness gets onto GitHub by what the factory posts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { finderOf, passagesFor, tellsAWeakness, whatIsPrivateIn, whyNotToPost } from "../../engine/privacy.ts";
import type { TickOutput } from "../../engine/shapes.ts";
import { printedIn, repairTicket } from "../../setup-card.ts";
import { by, COLLEAGUE, HEAD_2, OWNER } from "./played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

const HOLE = {
	// A key that got out is a person's in a private repository, too.
	text: "The form takes any price from the browser, and leaks the API key.",
	blocking: true,
	private: true,
	file: "src/cart.py",
	line: 12,
};
const TICKET = {
	key: "ticket:k3",
	title: "Bump Python",
	text: "The nightly job of our biggest client still needs the old release, so keep both until March.",
};
/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;

describe("a weakness that a review found", () => {
	it("goes to the owner on a card, and the posted review only says that there is something", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");

		const output = await shop.finish("review", 12, { ...CHANGES, findings: [...CHANGES.findings, HOLE] });

		const [ask] = output.actions;
		assert.ok(ask?.type === "ask");
		t.assert.snapshot({ text: ask.text, choices: ask.choices });
		t.assert.snapshot(shop.writes);
		assert.doesNotMatch(JSON.stringify([output.log, output.warnings, shop.item(12).note]), /any price/);
	});

	it("is told to the repair and to the next review, and is gone after a pass", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, { ...CHANGES, findings: [HOLE] });

		const [repair] = (await shop.answer("ship", 12, "stuck", "Let an agent repair it")).actions;
		assert.ok(repair?.type === "start" && repair.task === "ship");
		assert.match(String(repair.facts.private_findings), /any price/);

		shop.push(pull);
		await shop.finish("ship", 12);
		const [review] = (await shop.tick("review")).actions;
		assert.ok(review?.type === "start");
		assert.match(String(review.facts.private_findings), /any price/);

		await shop.finish("review", 12, PASS);
		assert.equal(shop.item(12).secret, null);
		assert.equal(shop.item(12).state, "ready");
	});

	it("is not taken for repaired because nothing on GitHub is open", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, { ...CHANGES, findings: [HOLE] });
		await shop.answer("ship", 12, "stuck", "Let an agent repair it");

		assert.deepEqual(kinds(await shop.finish("ship", 12)), ["start"]);
		assert.equal(shop.item(12).tries, 1);
	});

	it("is a person's to pass on when the pull request isn't ours", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull({ ...by(COLLEAGUE), headRefName: "voucher" });
		await shop.tick("review");
		const [ask] = (await shop.finish("review", 12, { ...CHANGES, findings: [HOLE] })).actions;
		assert.ok(ask?.type === "ask");
		assert.equal(ask.choices[0], "I told its author");

		await shop.answer("review", 12, "stuck", "I told its author");
		assert.equal(shop.item(12).state, "findings");
		assert.deepEqual(kinds(await shop.tick("review")), []);

		shop.push(pull, HEAD_2);
		assert.deepEqual(kinds(await shop.tick("review")), ["start"]);
	});

	it("holds nothing up when it doesn't block: it stands on the merge card, and GitHub hears no word of it", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		await shop.tick("review");
		const output = await shop.finish("review", 12, { ...PASS, findings: [{ ...HOLE, blocking: false }] });

		assert.deepEqual(kinds(output), []);
		assert.equal(shop.item(12).state, "ready");
		assert.match(String(shop.writes[0]?.body), /nothing to change[\s\S]*Adds the voucher/);
		assert.doesNotMatch(JSON.stringify([shop.writes, output.log, shop.item(12).note]), /any price|in private/);

		const [ask] = (await shop.tick("ship")).actions;
		assert.ok(ask?.type === "ask" && ask.card === "merge", "it asks, whatever the setting");
		assert.match(ask.text, /\n\nTold only to you: src\/cart\.py:12: The form takes any price/);
		await shop.answer("ship", 12, "merge", "Merge");
		assert.equal(shop.item(12).state, "merged");
		assert.equal(shop.item(12).told, null);
	});

	it("that doesn't block is told at once about somebody else's pull request, which has passed all the same", async (t) => {
		const shop = new Shop(t);
		shop.addPull({ ...by(COLLEAGUE), headRefName: "voucher" });
		await shop.tick("review");
		const report = { ...PASS, findings: [{ ...HOLE, blocking: false }] };
		const [ask] = (await shop.finish("review", 12, report)).actions;
		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /@kim's to repair[\s\S]*any price/);

		await shop.answer("review", 12, "stuck", "I told its author");
		assert.equal(shop.item(12).state, "ready");
	});

	it("is kept back by its words when the review forgot to say so", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");
		const report = {
			...CHANGES,
			summary: "An XSS.",
			findings: [{ text: "An SQL injection reveals the password.", blocking: true }],
		};
		await shop.finish("review", 12, report);

		assert.equal(shop.item(12).state, "stuck");
		assert.doesNotMatch(JSON.stringify(shop.writes), /XSS|injection/);
	});

	for (const [text, tells] of [
		["The log exposes the customer's token.", true],
		["It leaks the API key into the page.", true],
		["The login bypass is still there.", true],
		["Use dependency injection here.", false],
		["The parser drops the last token.", false],
		["The key of the map is wrong.", false],
	] as const)
		it(`${tells ? "shows" : "doesn't show"} in “${text}”`, () => {
			assert.equal(tellsAWeakness(text), tells);
		});
});

describe("a review that holds something private", () => {
	for (const [what, summary, why] of [
		["a secret", `It logs ${TOKEN}.`, /holds something that looks like a secret/],
		[
			"a passage of a ticket",
			"Our biggest client still needs the OLD release, so it is right.",
			/holds a passage of a private ticket/,
		],
	] as const)
		it(`isn't posted, and a card says so: ${what}`, async (t) => {
			const shop = new Shop(t);
			shop.tickets = [TICKET];
			shop.addPull();
			await shop.tick("review");

			assert.deepEqual(kinds(await shop.finish("review", 12, { ...PASS, summary })), ["ask"]);
			assert.deepEqual(shop.writes, []);
			assert.match(shop.item(12).note, /^Its review isn't posted: it holds /);
			assert.match(shop.item(12).note, why);
		});

	it("is posted with a word of the list where the repository is private", async (t) => {
		const shop = new Shop(t);
		shop.repository.isPrivate = true;
		shop.settings = { ...shop.settings, privateWords: ["Globex"] };
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, summary: "Works for Globex, too." });

		assert.equal(shop.writes.length, 1);
	});
});

/** The history says what it was: our own check, and not GitHub. */
const OUR_OWN_CHECK = [["a text must not go onto GitHub", "factory", "stuck"]];

function whyItStopped({ steps }: TickOutput): readonly (readonly string[])[] {
	return steps.filter(({ to }) => to === "stuck").map(({ when, by, to }) => [when, by, to]);
}

describe("what a session hands in", () => {
	for (const [what, text] of [
		["a secret", `It takes ${TOKEN}.`],
		["a passage of a ticket", "Our biggest client still needs the old release, so it is right."],
	] as const)
		it(`is no pull request with ${what} in it`, async (t) => {
			const shop = new Shop(t);
			shop.tickets = [TICKET];
			await shop.tick("code");
			shop.branches.add("factory/ticket-k3");

			const said = await shop.finish("code", "ticket:k3", { kind: "pull request", title: "Bump", text });
			assert.deepEqual(kinds(said), ["ask"]);
			assert.deepEqual(whyItStopped(said), OUR_OWN_CHECK);
			assert.deepEqual(shop.writes, []);
			assert.match(
				shop.item("ticket:k3").note,
				new RegExp(`isn't opened: the text holds .*${what.split(" ").at(-1)}`),
			);
		});

	it("may name a weakness that the issue on GitHub names", async (t) => {
		const shop = new Shop(t);
		shop.addIssue({ body: "The search has an SQL injection." });
		await shop.tick("code");
		shop.branches.add("factory/7-add-a-gift-card");
		await shop.finish("code", 7, {
			kind: "pull request",
			title: "Quote the search",
			text: "Closes the SQL injection.",
		});

		assert.equal(shop.item(7).state, "proposed");
	});

	it("is no answer with something private in it", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
		const before = shop.writes.length;

		const answers = [{ thread: "thread-1", text: `It takes ${TOKEN}.` }];
		const said = await shop.finish("ship", 12, { answers });
		assert.deepEqual(kinds(said), ["ask"]);
		assert.deepEqual(whyItStopped(said), OUR_OWN_CHECK);

		assert.equal(shop.writes.length, before);
		assert.equal(
			shop.item(12).note,
			"An answer of its session isn't posted: it holds something that looks like a secret.",
		);
	});
});

it("an answer that names a weakness is posted in a private repository, and held back in a public one", async (t) => {
	const shop = new Shop(t);
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, CHANGES);
	await shop.tick("ship");
	await shop.finish("ship", 12, { answers: [{ thread: "thread-1", text: "It closes the SQL injection." }] });

	assert.equal(shop.item(12).state, "found");
	const priv = { words: [], tickets: [], said: [] };
	assert.equal(whyNotToPost("Closes an SQL injection.", priv), "words about a weakness");
	assert.equal(whyNotToPost("Closes an SQL injection.", { ...priv, isAmongUs: true }), null);
});

describe("our pull request", () => {
	it("with something private in its text is left alone, never merged, and a warning says so", async (t) => {
		const shop = new Shop(t);
		shop.repository.isPrivate = false;
		shop.settings = { ...shop.settings, privateWords: ["Globex"], merge: "by-itself" };
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		pull.body = "As Globex asked.";

		const { warnings } = await shop.tick("ship");

		assert.deepEqual(
			warnings.map(({ text }) => text),
			[
				"#12: Its text or a comment on GitHub holds the word “Globex” from the private list. Take it out there, now.",
			],
		);
		assert.equal(pull.ended, null);

		pull.body = "As a client asked.";
		await shop.tick("ship");
		assert.equal(pull.ended, "merged");
	});

	it("is looked through with the comments the factory wrote", async (t) => {
		const shop = new Shop(t);
		shop.tickets = [TICKET];
		const pull = shop.addPull();
		shop.comment(pull, OWNER, `Because ${TICKET.text}`);

		const { actions, warnings } = await shop.tick("review");

		assert.deepEqual(actions, []);
		assert.match(String(warnings[0]?.text), /a passage of a private ticket/);
	});
});

describe("what is private", () => {
	const ticket = {
		key: "ticket:k1",
		title: "Initech gets its own price list",
		text: "Ask Peter for the numbers first.",
	};
	for (const [text, found] of [
		["Initech gets its own price list.", true],
		["Ask Peter for the numbers first!", true],
		["A price list of its own for one customer.", false],
	] as const)
		it(`is a ticket's title or a short ticket as a whole: ${text}`, () => {
			assert.equal(whatIsPrivateIn(text, { said: [], words: [], tickets: [ticket] }) !== null, found);
		});

	it("is named with the words that are the ticket's", () => {
		const inOwnWords = "As they say: the nightly job of our biggest client still needs the old release.";
		assert.equal(
			whatIsPrivateIn(inOwnWords, { said: [], words: [], tickets: [ticket, TICKET] }),
			"a passage of a private ticket: “the nightly job of our biggest client still”",
		);
	});

	it("is no title of a few words, which anybody would write", () => {
		const short = { ...ticket, title: "Move to Python 3.14" };
		assert.equal(whatIsPrivateIn("Move to Python 3.14", { said: [], words: [], tickets: [short] }), null);
	});

	it("is of the factory's own ticket only what the setup printed", () => {
		const { title, text } = repairTicket("acme/shop", {
			why: "Peter's price list for Initech is not in the folder data.",
		});
		const own = { key: "ticket:k2", title, text, unquotable: printedIn(text) };
		const isPrivate = (said: string) => whatIsPrivateIn(said, { said: [], words: [], tickets: [own] }) !== null;
		assert.equal(isPrivate(`${title}\n\nIt is done when the script ends with 0 in a fresh worktree, twice.`), false);
		assert.equal(isPrivate("Peter's price list for Initech is not in the folder data."), true);
	});

	const words = ["Globex", "C++ Ltd.", " Umbrella  ", " ", " - ", "Acme Bank", "Rolls-Royce"];
	for (const [text, found] of [
		["GLOBEX!", true],
		["globex-prices.txt", true],
		["my_globex_file", true],
		["Globexian", false],
		["for C++ Ltd., too", true],
		["Umbrella", true],
		["C Ltd.", false],
		["for Acme\nBank", true],
		["# for acme\n#   bank", true],
		["*Acme* Bank", true],
		["acme-bank.txt", true],
		["my_acme_bank_file", true],
		["class AcmeBank", true],
		["Rolls Royce", true],
		["acmebankers", false],
		["the bank of Acme", false],
		["Acme, our bank", false],
		["a - b", false],
	] as const)
		it(`is ${found ? "" : "not "}in “${text}”`, () => {
			assert.equal(whatIsPrivateIn(text, { said: [], words, tickets: [] }) !== null, found);
		});

	it("is for a commit only what the ticket doesn't give between marks", () => {
		const text = [
			"Ask Peter for all the numbers of the last year first.",
			'Then write "Our prices hold until the end of this year" and `npm run a b c d e f g h`.',
			"> We are closed on every first Monday of the month.",
			"```\none two three four five six seven eight nine\n```",
			"Short end.",
		].join("\n");
		const all = passagesFor({ key: "ticket:k1", title: "Initech gets a price list of its own", text });
		assert.deepEqual(
			all.filter((passage) => passage.split(" ").length !== 8),
			["ask peter for all the numbers of the last year first then write"],
		);
		assert.equal(all[0], "initech gets a price list of its own");
		assert.equal(all.length, 8);
		assert.deepEqual(passagesFor({ key: "ticket:k2", title: "Move it", text: "To Python 3.14" }), []);
		const own = { key: "ticket:k3", title: "Repair the setup of acme/shop, which fails", text: "x", unquotable: "" };
		assert.deepEqual(passagesFor(own), [], "of the factory's own ticket nothing but what it says so of");
	});

	it("is a run of eight words, and none of seven", () => {
		const isPrivate = (text: string) => whatIsPrivateIn(text, { said: [], words: [], tickets: [TICKET] }) !== null;
		assert.equal(isPrivate("Old release, so keep both until March."), false);
		assert.equal(isPrivate("The old release, so keep both until March."), true);
	});

	it("is no short run of words that a ticket shares with every text", () => {
		assert.equal(
			whatIsPrivateIn("Bump Python, so keep both until March.", { said: [], words: [], tickets: [TICKET] }),
			null,
		);
	});
});

describe("a list of private names", () => {
	const names = ["Globex", "Acme Bank", "J. Doe", "O'Neill", "Zoë Müller", ".vault", "db.acme.example", " - ", ""];
	const find = finderOf(names);
	for (const [text, found] of [
		["for GLOBEX.", "Globex"],
		["globex", "Globex"],
		["the people of Acme\nBank in May", "Acme Bank"],
		["# For the good people of acme\n#   bank\n", "Acme Bank"],
		["Fix acme-bank", "Acme Bank"],
		["ACME_BANK = 1", "Acme Bank"],
		["class AcmeBank:", "Acme Bank"],
		["acme acme bank", "Acme Bank"],
		["as j. doe said", "J. Doe"],
		["as O'Neill asked", "O'Neill"],
		["Frau Zoe\u0308 Mu\u0308ller", "Zoë Müller"],
		["see .vault/key", ".vault"],
		["host=db.acme.example;", "db.acme.example"],
	] as const)
		it(`is found in ${JSON.stringify(text)}`, () => assert.equal(find(text), found));

	for (const text of [
		"Globexian",
		"The bank of Acme; Acme's own bank; acmebankers",
		"J, Doe",
		"a.vault",
		"db-acme-example",
		"vault",
		"",
	])
		it(`isn't found in ${JSON.stringify(text)}`, () => assert.equal(find(text), undefined));

	it("is found as a plain pattern for each name finds it, whatever the names and the text", () => {
		// The slow way: right by looking at it.
		const slowly = (names: readonly string[], text: string) =>
			names.filter((name) => {
				const pieces = name
					.trim()
					.normalize("NFC")
					.split(/[\s_-]+/)
					.filter(Boolean);
				if (!/[\p{L}\p{N}]/u.test(name)) return false;
				const whole = pieces.map((each) => each.replace(/[.[\]{}()*+?^$|\\/]/g, "\\$&")).join("[^\\p{L}\\p{N}]*");
				return new RegExp(`(?<![\\p{L}\\p{N}])${whole}(?![\\p{L}\\p{N}])`, "iu").test(text.normalize("NFC"));
			});
		const signs = [
			..."aAbB1 -_./\n",
			"\u0130",
			"i",
			"\u0131",
			"ß",
			"ẞ",
			"σ",
			"ς",
			"Σ",
			"ſ",
			"s",
			"S",
			"µ",
			"μ",
			"\u212a",
			"k",
			"é",
			"e\u0301",
			"🎁",
		];
		// Always the same row of numbers, so that a red one can be looked at again.
		let seed = 20_261_224;
		const next = (below: number) => {
			seed = (seed * 48_271) % 2_147_483_647;
			return seed % below;
		};
		const some = (most: number) => Array.from({ length: 1 + next(most) }, () => signs[next(signs.length)]).join("");
		for (let turn = 0; turn < 3000; turn += 1) {
			const listed = [some(5), some(4)];
			const text = next(2) === 0 ? some(14) : `${some(3)}${listed[0]?.toUpperCase()}${some(3)}`;
			const right = slowly(listed, text);
			const found = finderOf(listed)(text);
			assert.equal(found !== undefined, right.length > 0, JSON.stringify({ listed, text, right, found }));
		}
	});

	for (const [name, text] of [
		["- Acme Corp", "for Acme Corp."],
		["-kranich", "Kranich"],
		["_intern_x", "see intern_x"],
		[".-é", ".  é"],
		["İnan", "von İnan"],
		["Straße 7", "STRAẞE 7"],
	] as const)
		it(`is found when a name on it is written ${JSON.stringify(name)}`, () =>
			assert.equal(finderOf([name])(text), name));

	it("may be very long", () => {
		const long = finderOf([...Array.from({ length: 100_000 }, (_, at) => `private-name-${at}`), "Globex"]);
		assert.equal(long(`${"private name, private card. ".repeat(100_000)} for Globex`), "Globex");
	});
});
