// A question of an agent at work on a real server: another agent answers it in a session of its own, and only what is a
// person's reaches a person.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { comes } from "../../shared/test/comes.ts";
import { type Advice, decisionIn, withDecisions } from "../advice.ts";
import { adviseJob } from "../advice-job.ts";
import type { FactoryId } from "../contract.ts";
import { issue, nothing, resultsOf, type Step, start, textOf, World } from "./kit.ts";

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
const ADVICE: Advice = {
	answer: "In cart.py.",
	why: "All helpers of one page stand beside it.",
	place: "AGENTS.md, Files",
	only_how_it_is_built: true,
};
const HANDED = {
	tool: "souliane__factory__code__pull_request",
	input: { title: "Add a gift card", text: "It can be given.", others: "Not looked: one more item." },
};
const asksAPerson: Step = {
	tool: "codemode",
	input: { code: 'return await tools.souliane__inbox__questions__ask({ question: "In dollars, too?" });' },
};

/** An agent at #7 that does `steps`, and one that answers with `advice`. */
async function atWork(steps: readonly Step[], advice: readonly Step[], facts = {}): Promise<FactoryId> {
	const factory = await world.factory(advice);
	const { provider, model } = await world.model(steps);
	await world.with(factory, (held, ctx) => held.changeStep!({ step: "code", model: { provider, model } }, ctx));
	await world.knows(factory, world.engine.isPublic);
	const item = issue();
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
		const mine = { ...QUESTION, about: "what the product does" };
		const factory = await atWork([{ tool: FIRST, input: mine }, asksAPerson, "I wait."], ["Never."]);
		await world.cards(1);
		const { results } = await heardIn(factory, 2);
		assert.match(results[0]!, /This is for a person, since it is about this: what the product does/);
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
			{ ...ADVICE, only_how_it_is_built: false, for_person: "Dollars, too?" },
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

	for (const [where, isPublic, facts] of [
		["a public repository", true, {}],
		["work a person sent back with words", false, { person_says: ["In dollars, too."] }],
		["the last try", false, { last_try: true }],
	] as const)
		it(`goes to a person as before in ${where}`, async () => {
			world.engine.isPublic = isPublic;
			await atWork([asksAPerson, "I wait."], ["Never."], facts);
			await world.cards(1);
			assert.equal(await world.made(), 1);
		});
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
	const lines = (...questions: readonly string[]) =>
		questions.flatMap(
			(question) => decisionIn({ asked: { ...asked, question }, status: "answered", advice: ADVICE }) ?? [],
		);
	const once = withDecisions("What it does.\n\n## Left out\n\nNothing.", lines("Where?"));
	assert.equal(withDecisions(once, lines("Where?")), once);
	const two = withDecisions(once, lines("Where?", "What name?"));
	assert.deepEqual([two.match(/## Decided/g)?.length, two.includes("## Left out")], [1, true]);
	assert.equal(decisionIn({ asked, status: "person" }), null);
	assert.equal(withDecisions("As it was.", []), "As it was.");
});
