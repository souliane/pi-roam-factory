// The guard of a chat in a factory's project, for the moments a real server doesn't show at will: a chat known as one stays
// closed while the server is away, also in a new worker, and no other session is held up by a fault of ours.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { questionTools } from "../../inbox/tools.ts";
import type { Standing } from "../chat-rule.ts";
import { Guard } from "../hand-over-hook.ts";
import { wasAChat } from "../stored-standing.ts";

/** An entry of a conversation, as far as the guard reads it. */
type Entry = { readonly kind: string; readonly model?: readonly object[] };
const told = (sections: Record<string, string | null>): Entry => ({
	kind: "pi.system",
	model: [{ role: "system", content: "", sections, timestamp: 0 }],
});
const CHAT = told({ factory: "<factory>…</factory>" });
const OTHER = told({ identity: "You are Pi." });
const SAID: Entry = { kind: "pi.user" };
const COMPACTED: Entry = { kind: "pi.compaction" };

/** A conversation's entries, the oldest first, three to a page. */
function keeps(...entries: readonly Entry[]) {
	const newest = entries.toReversed();
	return {
		entries: async (_query: unknown, _limit: number, cursor: { at: number } | undefined) => {
			const at = cursor?.at ?? 0;
			return { items: newest.slice(at, at + 3), ...(at + 3 < newest.length ? { next: { at: at + 3 } } : {}) };
		},
	};
}

/** What the agent is told when it calls `name`; `undefined`: the call goes on. */
async function said(guard: Guard, { name = "bash", kept = keeps() } = {}): Promise<string | undefined> {
	// A hook tells nothing of its handlers' types.
	const { beforeTool } = guard.hook().handlers as {
		beforeTool: (...given: unknown[]) => Promise<{ block: string } | undefined>;
	};
	return (await beforeTool({ name, arguments: {} }, kept, context))?.block;
}

/** A guard whose server answers in turn; `undefined`: it isn't there. The last one repeats. */
function guarded(...answers: readonly (Standing | undefined)[]) {
	let asked = 0;
	const guard = new Guard(async () => {
		const answer = answers[Math.min(asked, answers.length - 1)];
		asked += 1;
		if (answer === undefined) throw new Error("no server");
		return answer;
	}, 1500);
	return { guard, asked: () => asked };
}

/** A guard whose server takes its time: each answer after so many milliseconds. The last one repeats. */
function guardedBy(...answers: readonly (readonly [Standing, number])[]): Guard {
	let asked = 0;
	return new Guard(() => {
		const [answer, ms] = answers[Math.min(asked, answers.length - 1)]!;
		asked += 1;
		return new Promise((done) => setTimeout(done, ms, answer));
	}, 4000);
}

const hung = () => new Guard(() => new Promise<Standing>(() => {}), 1500);

async function took(work: () => Promise<unknown>): Promise<number> {
	const began = performance.now();
	await work();
	return performance.now() - began;
}

const TICKET = /is closed here.*Write it a ticket with souliane__factory__factory__create_ticket/;
const AWAY = /is closed here.*doesn't answer just now.*turn Factory off on the Plugins page/;

describe("a call while the server answers", () => {
	it("goes by its word, each time anew, but for what is open to all", async () => {
		const { guard, asked } = guarded("free", "chat", "free");
		assert.equal(await said(guard), undefined);
		assert.match((await said(guard))!, TICKET);
		assert.equal(await said(guard, { name: "read" }), undefined);
		assert.equal(asked(), 2);
		assert.equal(await said(guard), undefined);
	});

	it("leaves every tool of the Inbox open to a chat", async () => {
		const { guard } = guarded("chat");
		assert.match((await said(guard))!, TICKET);
		for (const { name } of questionTools()) assert.equal(await said(guard, { name }), undefined, name);
	});

	it("waits for a first word that comes late", async () => {
		assert.match((await said(guarded(undefined, undefined, "chat").guard))!, TICKET);
	});

	it("is refused in a new chat though the server is slow, also when a text asked before", async () => {
		const slow = (ms: number) =>
			new Guard(() => new Promise((answer) => setTimeout(answer, ms, "chat" as const)), 4000);
		const guard = slow(1500);
		assert.equal(await guard.soon(async () => false, context), undefined);
		assert.match((await said(guard))!, TICKET);
		assert.match((await said(guard))!, /is closed here/);
		assert.match((await said(slow(2500)))!, TICKET);
	});

	it("goes by an answer that came after the last call gave up", async () => {
		const guard = guardedBy(["free", 0], ["chat", 1300]);
		assert.equal(await said(guard), undefined);
		assert.equal(await said(guard), undefined, "what was said last holds for now");
		await new Promise((later) => setTimeout(later, 600));
		assert.match((await said(guard))!, /is closed here/);
	});

	it("asks one question at a time", async () => {
		let open = 0;
		let most = 0;
		const guard = new Guard(async () => {
			open += 1;
			most = Math.max(most, open);
			await new Promise((later) => setTimeout(later, 200));
			open -= 1;
			return "free";
		}, 1500);
		await Promise.all([said(guard), said(guard), guard.soon(async () => false, context)]);
		assert.equal(most, 1);
	});

	it("is refused for a tool that nobody knows yet", async () => {
		assert.match((await said(guarded("chat").guard, { name: "acme__tomorrow" }))!, TICKET);
	});
});

describe("a call while the server is away", () => {
	it("stays refused in a session known as a chat, and tells the way out", async () => {
		const { guard } = guarded("chat", undefined, undefined, "free");
		assert.match((await said(guard))!, TICKET);
		assert.match((await said(guard))!, AWAY);
		assert.match((await said(guard))!, AWAY);
		assert.equal(await said(guard), undefined, "until the server says otherwise");
	});

	it("stays refused after a restart, by what the session keeps", async () => {
		assert.match((await said(guarded(undefined).guard, { kept: keeps(OTHER, CHAT, SAID, SAID, SAID, SAID) }))!, AWAY);
		assert.match((await said(hung(), { kept: keeps(CHAT, SAID) }))!, AWAY);
	});

	it("goes on elsewhere, and where nobody knows, after one long wait only", async () => {
		assert.equal(await said(guarded("free", undefined).guard), undefined);
		const guard = hung();
		assert.ok((await took(async () => assert.equal(await said(guard), undefined))) > 1400);
		assert.ok((await took(async () => assert.equal(await said(guard), undefined))) < 1400);
	});

	it("goes on when what the session keeps can't be read", async () => {
		const broken = { entries: () => Promise.reject(new Error("no store")) } as never;
		assert.equal(await said(guarded(undefined).guard, { kept: broken }), undefined);
	});
});

it("what a session keeps is the newest word of its prompt", async () => {
	const was = (...entries: readonly Entry[]) => wasAChat(keeps(...entries) as never, context);
	assert.equal(await was(), false);
	assert.equal(await was(OTHER, SAID), false);
	assert.equal(await was(CHAT, OTHER, SAID), true);
	assert.equal(await was(CHAT, SAID, told({ factory: null }), SAID), false);
	// A new start tells every section once more.
	assert.equal(await was(CHAT, COMPACTED, CHAT, SAID), true);
	assert.equal(await was(CHAT, COMPACTED, OTHER, SAID), false);
	assert.equal(await was(CHAT, COMPACTED, SAID), true);
});
