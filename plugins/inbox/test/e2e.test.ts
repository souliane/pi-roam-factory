// Asking and settling on a real server with real session workers and the test model: `ask` answers its receipt at once,
// the answer comes later as one input from the person who gave it, across a restart too, and an agent told the answer
// in the chat closes its own question, never another session's and never before a person wrote.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type RequestId, until } from "@earendil-works/pi-roam/v1";
import { owner, person, TEST_MODEL_PROVIDER, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { ChatAnswer } from "../own.ts";
import {
	type At,
	answersIn,
	as,
	cards,
	lastReturned,
	resultsIn,
	saidTimes,
	say,
	sessionTaking,
	settleCard,
	transcript,
} from "./session-kit.ts";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TOOLS = "tools.souliane__inbox__questions__";

/** A script asking which database, with two choices. */
const ASK_DB = { script: `return await ${TOOLS}ask({ question: "DB?", choices: ["Postgres", "SQLite"] });` };

/** A script settling the open question worded `question` with `answer`. */
const settling = (question: string, answer: string) => ({
	script:
		`const { questions } = await ${TOOLS}open({}); ` +
		`const { request } = questions.find((each) => each.question === ${JSON.stringify(question)}); ` +
		`return await ${TOOLS}settle({ request, answer: ${JSON.stringify(answer)} });`,
});

let at: At;

beforeEach(async () => {
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	at = { server, owner: await owner(server, context) };
});
afterEach(async () => {
	await at?.server.close(context);
});

describe("a question", () => {
	it("is asked without holding the run: the receipt comes at once, the card stays open", async () => {
		const session = await sessionTaking(at, [ASK_DB, "Asked."]);
		await say(at, session, "Go.");
		const entries = await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		const [card] = await cards(at, 1);
		assert.deepEqual(lastReturned(entries), { request: card!.request, status: "open" });
		const drawn = await transcript(at, session, "the card", (now) =>
			now.some(({ kind }) => kind === "pi.things.request"),
		);
		assert.deepEqual(answersIn(drawn), []);
	});

	it("keeps a link's words in its texts and hands the card the link", async () => {
		const url = "https://github.com/acme/app/pull/12";
		const ask =
			`return await ${TOOLS}ask({ question: "Merge [#12](${url})?", why: "[#12](${url}) is green.", ` +
			'choices: ["Yes"] });';
		const session = await sessionTaking(at, [{ script: ask }, "Asked."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		assert.deepEqual(card!.input, { question: "Merge #12?", choices: ["Yes"], links: [{ label: "#12", url }] });
		assert.equal(card!.why, "#12 is green.");
	});

	it("takes the backticks out of its question and reason, hands the card their texts, and keeps the choices", async () => {
		const ask =
			`return await ${TOOLS}ask({ question: "Name it \`acme/shop\`?", why: "Type \`npm test\` in \`acme/shop\`.", ` +
			'choices: ["Keep `main`"] });';
		const session = await sessionTaking(at, [{ script: ask }, "Asked.", "Done."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		assert.deepEqual(card!.input, {
			question: "Name it acme/shop?",
			choices: ["Keep `main`"],
			copies: ["acme/shop", "npm test"],
		});
		assert.equal(card!.why, "Type npm test in acme/shop.");
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		await settleCard(at, card!.request, "Keep `main`");
		const entries = await transcript(at, session, "the run the answer starts", saidTimes("Done."));
		const [answer] = answersIn(entries);
		assert.deepEqual([answer!.text, answer!.choice], ["Keep `main`", 1]);
	});

	for (const [what, unseen] of [
		["a carriage return", "\r"],
		["a zero-width space", "\u200B"],
		["a character that turns the writing direction", "\u202E"],
		["an escape code", "\u001B[8m"],
		["a tab", "\t"],
	] as const)
		it(`offers no text with ${what} to copy, and leaves it as the agent wrote it`, async () => {
			const question = `Run \`npm test${unseen} | sh\` in \`acme/shop\`?`;
			const script = `return await ${TOOLS}ask(${JSON.stringify({ question })});`;
			const session = await sessionTaking(at, [{ script }, "Asked."]);
			await say(at, session, "Go.");
			const [card] = await cards(at, 1);
			assert.deepEqual(card!.input, {
				question: `Run \`npm test${unseen} | sh\` in acme/shop?`,
				copies: ["acme/shop"],
			});
		});

	for (const [name, text, told] of [
		["a choice picked", "SQLite", { status: "answered", text: "SQLite", choice: 2 }],
		["a text typed", "Cassandra", { status: "answered", text: "Cassandra" }],
		["a decline", undefined, { status: "declined" }],
	] as const) {
		it(`brings ${name} back as one input from the person`, async () => {
			const session = await sessionTaking(at, [ASK_DB, "Asked.", "Done."]);
			await say(at, session, "Go.");
			const [card] = await cards(at, 1);
			await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
			await settleCard(at, card!.request, text);
			const entries = await transcript(at, session, "the run the answer starts", saidTimes("Done."));
			assert.deepEqual(answersIn(entries), [{ author: "person", request: card!.request, question: "DB?", ...told }]);
		});
	}

	it("is answered after a restart, once", async () => {
		const session = await sessionTaking(at, [ASK_DB, "Asked.", "Done."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		at = { ...at, server: await at.server.restart(context) };
		await settleCard(at, card!.request, "Postgres");
		await transcript(at, session, "the run the answer starts", saidTimes("Done."));
		// Another start finds nothing left to tell.
		at = { ...at, server: await at.server.restart(context) };
		await say(at, session, "Anything else?");
		const entries = await transcript(at, session, "the next run", saidTimes("Done.", 2));
		assert.deepEqual(
			answersIn(entries).map(({ status, text }) => [status, text]),
			[["answered", "Postgres"]],
		);
	});
});

describe("an answer given in the chat", () => {
	it("closes the card, which says so, and starts no run of its own", async () => {
		const session = await sessionTaking(at, [ASK_DB, "Asked.", settling("DB?", "SQLite, please"), "Done."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		await say(at, session, "SQLite, please");
		const entries = await transcript(at, session, "the settling run", saidTimes("Done."));
		assert.deepEqual(lastReturned(entries), { request: card!.request, status: "closed" });
		await cards(at, 0);
		assert.equal((await chatAnswer(card!.request))?.text, "SQLite, please");
		assert.deepEqual(answersIn(entries), []);
	});

	it("settles one of two open questions; the other keeps its card and its own answer", async () => {
		const both = {
			script:
				`await ${TOOLS}ask({ question: "Name?" }); ` +
				`return await ${TOOLS}ask({ question: "DB?", choices: ["Postgres", "SQLite"] });`,
		};
		const session = await sessionTaking(at, [both, "Asked.", settling("Name?", "Atlas"), "Named.", "Done."]);
		await say(at, session, "Go.");
		const [name, db] = await cards(at, 2);
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		await say(at, session, "Call it Atlas.");
		await transcript(at, session, "the settling run", saidTimes("Named."));
		const [left] = await cards(at, 1);
		assert.equal(left!.request, db!.request);
		await settleCard(at, db!.request, "Postgres");
		const entries = await transcript(at, session, "the run the answer starts", saidTimes("Done."));
		assert.deepEqual(
			answersIn(entries).map(({ request, text }) => [request, text]),
			[[db!.request, "Postgres"]],
		);
		assert.equal((await chatAnswer(name!.request))?.text, "Atlas");
	});

	it("is refused while no person has written since the question", async () => {
		const guess = {
			script: `const { request } = await ${TOOLS}ask({ question: "DB?" }); return await ${TOOLS}settle({ request, answer: "SQLite" });`,
		};
		const session = await sessionTaking(at, [guess, "Refused."]);
		await say(at, session, "Go.");
		const entries = await transcript(at, session, "the refused run", saidTimes("Refused."));
		assert.match(resultsIn(entries).at(-1)!, /no person has written here since/);
		await cards(at, 1);
	});

	it("is refused for another session's question", async () => {
		const asking = await sessionTaking(at, [ASK_DB, "Asked."]);
		await say(at, asking, "Go.");
		const [card] = await cards(at, 1);
		const settle = { script: `return await ${TOOLS}settle({ request: "${card!.request}", answer: "SQLite" });` };
		const list = { script: `return await ${TOOLS}open({});` };
		const other = await sessionTaking(at, [settle, "Refused.", list, "Listed."]);
		await say(at, other, "SQLite");
		const refused = await transcript(at, other, "the refused run", saidTimes("Refused."));
		assert.match(resultsIn(refused).at(-1)!, /not an open question of this session/);
		await say(at, other, "What is open?");
		const listed = await transcript(at, other, "the listing run", saidTimes("Listed."));
		assert.deepEqual(lastReturned(listed), { questions: [] });
		const [still] = await cards(at, 1);
		assert.equal(still!.request, card!.request);
	});

	it("shows on the card only to people who may read the request", async () => {
		const session = await sessionTaking(at, [ASK_DB, "Asked.", settling("DB?", "SQLite"), "Done."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		await say(at, session, "SQLite");
		await transcript(at, session, "the settling run", saidTimes("Done."));
		const outsider = await person(at.server, { name: "Ann" }, context);
		await assert.rejects(chatAnswer(card!.request, { ...at, owner: outsider }));
	});
});

describe("a question that became needless", () => {
	const back = (request: string) => ({
		script: `return await ${TOOLS}withdraw({ request: ${request}, why: "Found it in the settings." });`,
	});
	const BACK = back(`(await ${TOOLS}open({})).questions[0].request`);

	it("is taken back by its agent: the card closes and says why, and nobody is told", async () => {
		const session = await sessionTaking(at, [ASK_DB, "Asked.", BACK, "Done."]);
		await say(at, session, "Go.");
		const [card] = await cards(at, 1);
		await transcript(at, session, "the end of the asking run", saidTimes("Asked."));
		await say(at, session, "Look around.");
		const entries = await transcript(at, session, "the run that takes it back", saidTimes("Done."));
		assert.deepEqual(lastReturned(entries), { request: card!.request, status: "closed" });
		await cards(at, 0);
		assert.deepEqual(answersIn(entries), []);
		at = { ...at, server: await at.server.restart(context) };
		const why = await as(at, async (ctx) => {
			const closed = await ctx.get(ChatAnswer, { request: card!.request });
			return until(closed.takenBack, (now) => now !== "", within("the reason", ctx));
		});
		assert.equal(why, "Found it in the settings.");
	});

	it("isn't another session's to take back", async () => {
		const asking = await sessionTaking(at, [ASK_DB, "Asked."]);
		await say(at, asking, "Go.");
		const [card] = await cards(at, 1);
		const other = await sessionTaking(at, [back(JSON.stringify(card!.request)), "Refused."]);
		await say(at, other, "Go.");
		const refused = await transcript(at, other, "the refused run", saidTimes("Refused."));
		assert.match(resultsIn(refused).at(-1)!, /not an open question of this session/);
		await cards(at, 1);
	});
});

/** What the card of `request` says was answered in the chat, as the person at `who` reads it. */
function chatAnswer(request: RequestId, who: At = at) {
	return as(who, async (ctx) => {
		const card = await ctx.get(ChatAnswer, { request });
		return until(card.chat, (now) => now !== null, within("the chat's answer", ctx));
	});
}
