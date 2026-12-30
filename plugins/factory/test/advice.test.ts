// A question of an agent at work on a real server: another agent answers it in a session of its own, and only what is a
// person's reaches a person.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { OPENED_BY_A_LOOP } from "../../loops/contract.ts";
import { comes } from "../../shared/test/comes.ts";
import { type Advice, decisionIn, type HandedAdvice, withDecisions } from "../advice.ts";
import { adviseJob } from "../advice-job.ts";
import type { FactoryId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { asksFirst } from "../session-facts.ts";
import { FOUND, PublicShop } from "./engine/public-shop.ts";
import { startOf } from "./engine/shop.ts";
import { issue, nothing, resultsOf, SHOP, type Step, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const FIRST = "souliane__factory__question__ask";
const ANSWER = "souliane__factory__advice__answer";
const QUESTION = {
	question: "Does the helper stand in cart.py or in a file of its own?",
	take: "In cart.py, since nothing else uses it.",
	about: "how it is built",
};
const SAID = { answer: "In cart.py.", why: "All helpers of one page stand beside it.", place: "AGENTS.md, Files" };
const ADVICE: HandedAdvice = { ...SAID, settled_by: "how it is built here" };
const HANDED = {
	tool: "souliane__factory__code__pull_request",
	input: { title: "Add a gift card", text: "It can be given.", others: "Not looked: one more item." },
};
const asksAPerson: Step = {
	tool: "codemode",
	input: { code: 'return await tools.souliane__inbox__questions__ask({ question: "In dollars, too?" });' },
};

/** An agent at #7, or at what `of` names, that does `steps`, and one that answers with `advice`. */
async function atWork(
	steps: readonly Step[],
	advice: readonly Step[],
	facts = {},
	of: (factory: FactoryId) => Promise<Item> = async () => issue(),
): Promise<FactoryId> {
	const factory = await world.factory(advice);
	const { provider, model } = await world.model(steps);
	await world.with(factory, (held, ctx) => held.changeStep!({ step: "code", model: { provider, model } }, ctx));
	await world.knows(factory, world.engine.isPublic);
	const item = await of(factory);
	const begin = start(item, { folder: world.clones });
	world.says(
		{ answer: { ...nothing, items: [item], actions: [{ ...begin, facts: { ...begin.facts, ...facts } }] } },
		// Whatever makes the loop look meanwhile, its agent is at work.
		{ answer: { ...nothing, items: [item] } },
	);
	await world.only(factory, "code");
	return factory;
}

/** The session of the agent at work, which isn't the first line once there is a ticket. */
async function sessionIn(factory: FactoryId) {
	const lines = await world.board(factory, "its session", (rows) => rows.some(({ building }) => building !== null));
	return lines.find(({ building }) => building !== null)!.building!;
}

async function heardIn(factory: FactoryId, count: number) {
	const entries = await world.transcript(
		await sessionIn(factory),
		`${count} calls`,
		(now) => resultsOf(now).length >= count,
	);
	return { results: resultsOf(entries), all: entries.map(textOf).join("\n") };
}

describe("a question of an agent at work", () => {
	it("is answered by another agent, and stands in the text of the pull request", async () => {
		const steps = [asksAPerson, { tool: FIRST, input: QUESTION }, "I wait.", HANDED, "Done."];
		const factory = await atWork(steps, [
			{ tool: "bash", input: { command: "touch changed.txt" } },
			{ tool: ANSWER, input: ADVICE },
			"Answered.",
		]);
		const [told] = (await world.told(1)) as { ended: string; report: { text: string } }[];
		assert.equal(told!.ended, "finished");
		assert.match(
			told!.report.text,
			/## Decided on the way\n\n.*no person was asked.*\n\n- Does the helper stand.* \*\*In cart\.py\.\*\*/,
		);
		const { results, all } = await heardIn(factory, 3);
		assert.match(results[0]!, /Ask with `souliane__factory__question__ask` first/);
		assert.match(results[1]!, /Another agent looks into it/);
		assert.match(all, /The answer: In cart\.py\.\n\nWhy: All helpers/);
		await world.cards(0);
		assert.equal(await world.made(), 1, "the session that answered is gone");
	});

	it("hears the answer between two commands while it works on something else", async () => {
		const work = Array.from({ length: 40 }, () => ({ tool: "bash", input: { command: "sleep 0.5" } }));
		const factory = await atWork(
			[{ tool: FIRST, input: QUESTION }, ...work, "I am through."],
			[{ tool: ANSWER, input: ADVICE }, "Answered."],
		);
		const entries = await world.transcript(await sessionIn(factory), "its end", (now) =>
			now.map(textOf).includes("I am through."),
		);
		const texts = entries.map(textOf);
		const heard = texts.findIndex((text) => text.includes("The answer: In cart.py."));
		assert.ok(heard > 0 && heard < texts.indexOf("I am through."), `${heard} of ${texts.length}`);
	});

	describe("that would bring something private into the pull request", () => {
		const PASSAGE = "The biggest client of the shop in Graz wants the voucher before the end of March";
		const ticket = (factory: FactoryId, text = PASSAGE) =>
			world.with(factory, (held, ctx) =>
				held.createTicket!({ title: "Vouchers", text: `${text}.`, repositories: "all" }, ctx),
			);

		it("is said in other words by the one that asks, and so is the answer by the one that answers", async () => {
			const quoting = { tool: FIRST, input: { ...QUESTION, question: `${PASSAGE}: where does its helper stand?` } };
			const steps = [
				{ tool: "bash", input: { command: "while [ ! -e ticket ]; do sleep 0.2; done" } },
				quoting,
				{ tool: FIRST, input: QUESTION },
				"I wait.",
				HANDED,
				"Done.",
			];
			const factory = await atWork(steps, [
				{ tool: ANSWER, input: { ...ADVICE, place: `The ticket: ${PASSAGE}` } },
				{ tool: ANSWER, input: ADVICE },
				"Answered.",
			]);
			await ticket(factory);
			writeFileSync(join(world.clones, "ticket"), "");
			const [told] = (await world.told(1)) as { report: { text: string } }[];
			assert.match(told!.report.text, /\*\*In cart\.py\.\*\* All helpers of one page.*\(AGENTS\.md, Files\)/);
			assert.doesNotMatch(told!.report.text, /Graz/);
			const { results } = await heardIn(factory, 4);
			assert.match(results[1]!, /the question stands in the pull request and holds .*Say it in other words/);
			assert.match(results[2]!, /Another agent looks into it/);
		});

		it("is left out where it became private only later, and the work is handed in all the same", async () => {
			const answer = "In cart.py, beside the helpers for the vouchers and the gift cards of the shop";
			const steps = [
				{ tool: FIRST, input: QUESTION },
				"I wait.",
				{ tool: "bash", input: { command: "while [ ! -e ticket ]; do sleep 0.2; done" } },
				HANDED,
				"Done.",
			];
			const factory = await atWork(steps, [{ tool: ANSWER, input: { ...ADVICE, answer } }, "Answered."]);
			await world.transcript(await sessionIn(factory), "the answer", (now) =>
				now.map(textOf).join().includes("The answer: "),
			);
			await ticket(factory, answer);
			writeFileSync(join(world.clones, "ticket"), "");
			const [told] = (await world.told(1)) as { report: { text: string } }[];
			assert.match(told!.report.text, /- One answer isn't shown here: it holds something that stays private\.$/);
			assert.doesNotMatch(told!.report.text, /beside the helpers/);
		});
	});

	it("is over with the work: nobody is asked any more, and the session that answers goes", async () => {
		const reads = { tool: "bash", input: { command: "ls -lR /" } };
		const factory = await atWork(
			[{ tool: FIRST, input: QUESTION }, "I wait."],
			[...Array.from({ length: 20 }, () => reads), "Late."],
		);
		await comes("the session that answers", async () => (await world.sessions()) === 2);
		const item = issue({ state: "closed" });
		world.says({ answer: { ...nothing, items: [item], actions: [{ type: "stop", key: item.key }] } });
		await world.ran(factory, "code");
		await comes("its end", async () => (await world.made()) === 1);
		await world.cards(0);
	});

	it("is answered from a script, too, which changes nothing either", async () => {
		const code = (line: string) => ({ tool: "codemode", input: { code: `return await tools.${line};` } });
		await atWork(
			[{ tool: FIRST, input: QUESTION }, "I wait.", HANDED, "Done."],
			[
				code(`bash({ command: "touch ${world.clones}/changed.txt" })`),
				code(`write({ path: "${world.clones}/changed.txt", content: "x" })`),
				code(`${ANSWER}(${JSON.stringify(ADVICE)})`),
				"Answered.",
			],
		);
		const [told] = (await world.told(1)) as { report: { text: string } }[];
		assert.match(told!.report.text, /\*\*In cart\.py\.\*\*/);
		assert.equal(existsSync(join(world.clones, "changed.txt")), false);
	});

	it("is answered by one that wrote its answer down only, once it is told to hand it in", async () => {
		await atWork(
			[{ tool: FIRST, input: QUESTION }, "I wait.", HANDED, "Done."],
			["In cart.py.", { tool: ANSWER, input: ADVICE }, "Answered."],
		);
		const [told] = (await world.told(1)) as { report: { text: string } }[];
		assert.match(told!.report.text, /\*\*In cart\.py\.\*\*/);
	});

	it("reaches a person at once where it is theirs, and only then may the agent ask one", async () => {
		const mine = { ...QUESTION, about: "money" };
		const factory = await atWork([{ tool: FIRST, input: mine }, asksAPerson, "I wait."], ["Never."]);
		await world.cards(1);
		const { results } = await heardIn(factory, 2);
		assert.match(results[0]!, /This is for a person, since it is about this: money/);
		assert.equal(await world.made(), 1, "nobody else was asked");
	});

	it("reaches a person where the change touches the rules, whatever is said of it", async () => {
		world.engine.touched = [".github/workflows/test.yml"];
		const factory = await atWork([{ tool: FIRST, input: QUESTION }, asksAPerson, "I wait."], ["Never."]);
		await world.cards(1);
		assert.match((await heardIn(factory, 1)).results[0]!, /touches \.github\/workflows\/test\.yml/);
	});

	for (const [why, advice] of [
		[
			"finds that it isn't about how it is built",
			{ ...ADVICE, settled_by: "only a person can", for_person: "Dollars, too?" },
		],
		["says nothing", undefined],
		["has a model that can't be reached", "\u0001call nothing {"],
	] as const)
		it(`reaches a person where the other agent ${why}`, async () => {
			const said = typeof advice === "string" ? [advice] : ["I can't tell."];
			const answers = typeof advice === "object" ? [{ tool: ANSWER, input: advice }, "Answered."] : said;
			const factory = await atWork([{ tool: FIRST, input: QUESTION }, "I wait.", asksAPerson, "I wait."], answers);
			await world.cards(1);
			const { all } = await heardIn(factory, 2);
			assert.match(all, /This is for a person\./);
			assert.ok(typeof advice !== "object" || all.includes("in these words, or plainer ones: Dollars, too?"));
		});

	for (const [where, facts] of [
		["work a person sent back with words", { person_says: ["In dollars, too."] }],
		["the last try", { last_try: true }],
		["work on a stranger's text", { outsider: true }],
		["a repair of work on a stranger's issue", { outsider: false, issues: [{ number: 7, outsider: true }] }],
	] as const)
		it(`goes to a person as before in ${where}`, async () => {
			await atWork([asksAPerson, "I wait."], ["Never."], facts);
			await world.cards(1);
			assert.equal(await world.made(), 1);
		});
});

const PRODUCT = { question: "Do sold vouchers run out, too?", take: "They do.", about: "what the product does" };
const WORDS = "That holds for sold ones, too.";
const BODY = "Sell vouchers.\n\nA voucher runs out after a year. That holds\nfor sold ones, too.";
const WRITTEN: HandedAdvice = {
	answer: "They do.",
	why: "It is said there.",
	place: "the issue",
	settled_by: "a written text says it",
	words: WORDS,
	where: "the issue",
};

describe("a question about what the product does", () => {
	const ASKS = [{ tool: FIRST, input: PRODUCT }, "I wait."];
	const handsIn = (advice: object) => [{ tool: ANSWER, input: { ...advice } }, "Answered."];

	/** The line of the pull request's text about an answer that was taken. */
	async function decided(advice: HandedAdvice, facts: object, of?: Parameters<typeof atWork>[3]) {
		await atWork([...ASKS, HANDED, "Done."], handsIn(advice), { base: "main", ...facts }, of);
		const [told] = (await world.told(1)) as { report: { text: string } }[];
		await world.cards(0);
		return told!.report.text.split("\n").at(-1);
	}

	/** All that the one that asked hears, where a person has to answer after all. */
	async function forAPerson(advice: object, facts: object): Promise<string> {
		const factory = await atWork([...ASKS, asksAPerson, "I wait."], handsIn(advice), { base: "main", ...facts });
		await world.cards(1);
		return (await heardIn(factory, 2)).all;
	}

	for (const [where, advice, facts, place] of [
		["the issue", WRITTEN, { body: BODY }, "the issue"],
		["an issue that the pull request closes", WRITTEN, { issues: [{ number: 7, body: BODY }] }, "the issue"],
		["a rule file", { ...WRITTEN, where: "`./AGENTS.md`" }, { body: "Sell vouchers." }, "AGENTS.md"],
		[
			"the issue, with what nobody sees left out",
			{ ...WRITTEN, words: `${WORDS}<!-- unseen -->` },
			{ body: BODY },
			"the issue",
		],
		[
			"a rule file, for the issue of a loop",
			{ ...WRITTEN, where: "AGENTS.md" },
			{ body: OPENED_BY_A_LOOP },
			"AGENTS.md",
		],
	] as const)
		it(`goes on where the words stand in ${where}, and names them in the pull request`, async () => {
			world.engine.rules = { "main:AGENTS.md": `## Vouchers\n\n- ${WORDS}` };
			const line = await decided(advice, facts);
			assert.equal(line, `- ${PRODUCT.question} **They do.** It is said there. (“${WORDS}” in ${place})`);
		});

	for (const [why, advice, facts] of [
		["the words stand nowhere", { ...WRITTEN, words: "Sold ones never run out." }, { body: BODY }],
		["the words are a piece of a sentence", { ...WRITTEN, words: "for sold ones, too." }, { body: BODY }],
		["only the folder of the work has the words", { ...WRITTEN, where: "AGENTS.md" }, {}],
		["the issue was opened by a loop", WRITTEN, { body: `${OPENED_BY_A_LOOP}\n\n${BODY}` }],
		["only the title says it, of an issue with no text", WRITTEN, { title: WORDS, body: "" }],
		["only the pull request says it", WRITTEN, { body: BODY, issues: [] }],
		["no ticket is there to say it", { ...WRITTEN, where: "the ticket" }, { body: BODY }],
		["the other agent goes by the code", { ...ADVICE, place: "cart.py" }, { body: BODY }],
	] as const)
		it(`reaches a person where ${why}`, async () => {
			writeFileSync(join(world.clones, "AGENTS.md"), WORDS);
			assert.match(await forAPerson(advice, facts), /This is for a person\. It wasn't found written down/);
		});

	it("is handed in once more with the words and where they stand, where one of the two is missing", async () => {
		const { words, ...without } = WRITTEN;
		const steps = [...ASKS, HANDED, "Done."];
		await atWork(steps, [{ tool: ANSWER, input: without }, ...handsIn(WRITTEN)], { body: BODY });
		const [told] = (await world.told(1)) as { report: { text: string } }[];
		assert.match(told!.report.text, /in the issue\)$/);
	});

	it("goes on where the ticket says it, and the pull request gets no word of the ticket", async () => {
		const text = `Vouchers for the biggest client in Graz. ${WORDS}`;
		const advice = { ...WRITTEN, where: "the ticket" };
		const line = await decided(advice, {}, async (factory) => {
			const { ticket } = await world.with(factory, (held, ctx) =>
				held.createTicket!({ title: "Vouchers", text, repositories: "all" }, ctx),
			);
			return issue({ key: `${SHOP}#ticket:${ticket}`, kind: "ticket", number: null, url: null });
		});
		assert.equal(line, `- ${PRODUCT.question} **They do.** It is said there. (the ticket says so)`);
	});

	it("goes on where the ticket of a pull request says it", async () => {
		const ticket = { title: "Vouchers", text: WORDS };
		const line = await decided({ ...WRITTEN, where: "ticket" }, { ticket });
		assert.match(line!, /\(the ticket says so\)$/);
	});
});

describe("a question of an agent at work in a public repository", () => {
	beforeEach(() => {
		world.engine.isPublic = true;
	});

	it("is answered by another agent there, too, also about what the product does", async () => {
		const steps = [{ tool: FIRST, input: PRODUCT }, "I wait.", HANDED, "Done."];
		await atWork(steps, [{ tool: ANSWER, input: WRITTEN }, "Answered."], { body: BODY });
		const [told] = (await world.told(1)) as { report: { text: string } }[];
		assert.match(told!.report.text, /\*\*They do\.\*\*.*in the issue\)$/);
		await world.cards(0);
	});

	it("is a person's in the repair of what a review kept private, since its answer would be public", async () => {
		const facts = { private_findings: "src/cart.py:12: The form takes any price from the browser." };
		await atWork([asksAPerson, "I wait."], ["Never."], facts);
		await world.cards(1);
		assert.equal(await world.made(), 1, "nobody else was asked");
	});

	it("is a person's in the repair of what its review found, since GitHub never got that", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		const owner = [{ what: "The tests name the customer Moonlight", file: "test/cart.py" }];
		await shop.finish("review", 7, { ...FOUND, findings: [], tells: { ...FOUND.tells, owner } });
		const { facts } = startOf(await shop.tick("ship"));
		await atWork([asksAPerson, "I wait."], ["Never."], facts);
		await world.cards(1);
		assert.equal(await world.made(), 1, "nobody else was asked");
	});

	it("is a person's at once where it holds something private, and isn't refused", async () => {
		const quoting = { ...QUESTION, question: "Does the helper for Moonlight stand in cart.py?" };
		const asks = [{ tool: FIRST, input: quoting }, asksAPerson, "I wait."];
		const factory = await atWork(asks, ["Never."], {}, async (made) => {
			await world.with(made, (held, ctx) => held.changeSettings!({ privateWords: ["Moonlight"] }, ctx));
			return issue();
		});
		await world.cards(1);
		const { results } = await heardIn(factory, 2);
		assert.match(results[0]!, /This is for a person, since it holds something that stays private/);
		assert.doesNotMatch(results[0]!, /private list/);
		assert.equal(await world.made(), 1, "nobody else was asked");
	});
});

it("in a public repository nothing a review found goes to another agent, however it is marked", () => {
	const asks = (facts: object, isPublic: boolean) =>
		asksFirst({ task: "ship", facts: JSON.stringify({ outsider: false, ...facts }) }, isPublic);
	const found = [{ findings: [{ thread: "here-1" }] }, { for_person: "Turn it on." }, { lessons: [{}] }];
	assert.deepEqual(
		found.map((facts) => [asks(facts, true), asks(facts, false)]),
		found.map(() => [false, true]),
	);
	assert.ok(asks({ findings: [{ thread: "talk" }] }, true), "a comment that stands on GitHub");
});

it("a fault on the way gives the question to a person, and the session that asked doesn't wait for ever", async (t) => {
	const said = t.mock.method(console, "error", () => {});
	let looks = 0;
	const parts = {
		self: { job: (_name: unknown, job: unknown) => job },
		rows: {},
		pulse: { beat: () => {} },
		tx: async () => {
			looks += 1;
			if (looks === 1) throw new Error("the disk is full");
			return undefined;
		},
	};
	const { run, finish } = adviseJob(parts as never) as unknown as Record<string, (...given: unknown[]) => unknown>;
	assert.deepEqual(await run!({ id: "1" }, context), {});
	assert.equal(looks, 3, "once in vain, then settled, then told");
	assert.ok(said.mock.callCount() <= 1);

	const written: unknown[] = [];
	const tx = { get: async () => ({ told: false }), update: (...given: unknown[]) => written.push(given.at(-1)) };
	await finish!({ args: { id: "1" } }, tx);
	assert.deepEqual(written, [{ told: true }]);
});

it("what was decided stands once in a text that is written anew", () => {
	const asked = { question: "Where?", take: "Here.", about: "how it is built" } as const;
	const advice: Advice = { ...SAID, only_how_it_is_built: true };
	const lines = (...questions: readonly string[]) =>
		questions.flatMap((question) => decisionIn({ asked: { ...asked, question }, status: "answered", advice }) ?? []);
	const once = withDecisions("What it does.\n\n## Left out\n\nNothing.", lines("Where?"));
	assert.equal(withDecisions(once, lines("Where?")), once);
	const two = withDecisions(once, lines("Where?", "What name?"));
	assert.deepEqual([two.match(/## Decided/g)?.length, two.includes("## Left out")], [1, true]);
	assert.equal(decisionIn({ asked, status: "person" }), null);
	assert.equal(withDecisions("As it was.", []), "As it was.");
});
