// How a settled question reads to the agent that asked it (`toldOf`): the answer's words and the choice they are, who
// it is from, and when there is nothing to tell.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RequestOutcome } from "@earendil-works/pi-roam/v1";
import { ANSWER_LEAD, toldOf } from "../answer.ts";
import type { Question } from "../own.server.ts";

const asked = {
	request: "r1",
	conversation: "1",
	after: 4,
	question: "DB?",
	choices: ["Postgres", "SQLite", "DuckDB"],
};
const question = { session: "s1", asked, chat: null, back: null } as unknown as Question;
const ann = { person: "p1", name: "Ann" };
const by = (kind: object) => ({ request: "r1", at: 1, ...kind }) as unknown as RequestOutcome;
const answer = (text: string, from: object[] = [{ ...ann, answer: { text } }]) =>
	by({ kind: "resolved", result: { text }, answers: from });

describe("an answered question", () => {
	it("tells the text and its choice, from the person who answered", () => {
		const told = toldOf(question, answer("SQLite"))!;
		assert.deepEqual(told.author, { kind: "person", ...ann });
		assert.deepEqual(told.data, { request: "r1", question: "DB?", status: "answered", text: "SQLite", choice: 2 });
		assert.equal(told.text, `${ANSWER_LEAD} ${JSON.stringify(told.data)}`);
	});

	it("tells the text alone when it is no choice: a near miss is the person's own words", () => {
		for (const text of ["sqlite", "SQLite ", "Neither"])
			assert.deepEqual(toldOf(question, answer(text))!.data, {
				request: "r1",
				question: "DB?",
				status: "answered",
				text,
			});
		const open = { ...question, asked: { ...question.asked, choices: undefined } } as Question;
		assert.equal(toldOf(open, answer("Atlas"))!.data.choice, undefined);
	});

	it("comes from the Inbox once the person who answered was removed", () => {
		assert.equal(toldOf(question, answer("SQLite", []))!.author.kind, "plugin");
		assert.equal(toldOf(question, by({ kind: "declined", by: "" }))!.author.kind, "plugin");
	});
});

describe("a question nobody answered", () => {
	it("tells a decline as the person's, an expiry as the Inbox's, with no text", () => {
		const declined = toldOf(question, by({ kind: "declined", by: "p1", name: "Ann" }))!;
		assert.deepEqual(declined.author, { kind: "person", ...ann });
		assert.deepEqual(declined.data, { request: "r1", question: "DB?", status: "declined" });
		const expired = toldOf(question, by({ kind: "expired", answers: [] }))!;
		assert.equal(expired.author.kind, "plugin");
		assert.deepEqual(expired.data, { request: "r1", question: "DB?", status: "expired" });
	});
});

describe("a closed card", () => {
	const closed = by({ kind: "closed", why: "withdrawn" });
	const chat = (conversation: string) =>
		({ ...question, chat: { text: "SQLite", at: 1, conversation } }) as unknown as Question;

	it("tells nothing: the agents withdrew it, or settled it in the conversation that asked", () => {
		assert.equal(toldOf(question, closed), undefined);
		assert.equal(toldOf(chat("1"), closed), undefined);
	});

	it("tells the asking conversation what another of its session's agents took from the chat, as no person's words", () => {
		const told = toldOf(chat("2"), closed)!;
		assert.equal(told.author.kind, "plugin");
		assert.deepEqual(told.data, { request: "r1", question: "DB?", status: "settled", text: "SQLite" });
	});

	it("tells the asking conversation why another of its session's agents took it back, and not the one that did", () => {
		const back = (conversation: string) =>
			({ ...question, back: { why: "Found it.", conversation } }) as unknown as Question;
		assert.equal(toldOf(back("1"), closed), undefined);
		const told = toldOf(back("2"), closed)!;
		assert.equal(told.author.kind, "plugin");
		assert.deepEqual(told.data, { request: "r1", question: "DB?", status: "withdrawn", text: "Found it." });
		assert.equal(toldOf(back("2"), answer("Postgres"))!.data.status, "answered");
	});

	it("keeps the card's own answer when it came before the chat's was recorded as the outcome", () => {
		assert.equal(toldOf(chat("2"), answer("Postgres"))!.data.text, "Postgres");
	});
});
