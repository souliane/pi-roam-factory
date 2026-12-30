// The guard of a chat in a factory's project, for the moments a real server doesn't show at will: a chat known as one stays
// closed while the server is away, and no other session is held up by a fault of ours.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { ChordError, type Context, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { questionTools } from "../../inbox/tools.ts";
import { comes } from "../../shared/test/comes.ts";
import type { Standing } from "../chat-rule.ts";
import { Guard } from "../hand-over-hook.ts";

/** What the agent is told when it calls `name`; `undefined`: the call goes on. */
async function said(guard: Guard, name = "bash"): Promise<string | undefined> {
	// A hook tells nothing of its handlers' types.
	const { beforeTool } = guard.hook().handlers as {
		beforeTool: (...given: unknown[]) => Promise<{ block: string } | undefined>;
	};
	return (await beforeTool({ name, arguments: {} }, {}, context))?.block;
}

/** A guard whose server answers in turn; `undefined`: it isn't there. The last one repeats. */
function guarded(...answers: readonly (Standing | undefined)[]) {
	let asked = 0;
	const guard = new Guard(async () => {
		const answer = answers[Math.min(asked, answers.length - 1)];
		asked += 1;
		if (answer === undefined) throw new Error("no server");
		return answer;
	});
	return { guard, asked: () => asked };
}

const TICKET = /is closed here.*Write it a ticket with souliane__factory__factory__create_ticket/;

describe("a call while the server answers", () => {
	it("goes by its word, asked anew each time, but for what is open to all", async () => {
		const { guard, asked } = guarded("chat", "free", "chat");
		assert.equal(await said(guard, "read"), undefined);
		assert.equal(asked(), 0);
		assert.match((await said(guard))!, TICKET);
		assert.equal(await said(guard), undefined);
		assert.match((await said(guard, "a_tool_nobody_knows"))!, TICKET);
	});

	it("asks one question at a time", async () => {
		let open = 0;
		let most = 0;
		const guard = new Guard(async () => {
			open += 1;
			most = Math.max(most, open);
			await pause(200);
			open -= 1;
			return "free";
		});
		await Promise.all([said(guard), said(guard), guard.standing(context)]);
		assert.equal(most, 1);
	});

	it("leaves every tool of the Inbox open to a chat", async () => {
		const { guard } = guarded("chat");
		for (const { name } of questionTools()) assert.equal(await said(guard, name), undefined, name);
	});
});

describe("a call while the server says nothing", () => {
	it("stays refused in a session known as a chat, and tells the way out", async () => {
		const { guard } = guarded("chat", undefined);
		await said(guard);
		assert.match((await said(guard))!, /can turn it off on the Plugins page/);
	});

	it("goes on elsewhere, and where nobody knows", async () => {
		for (const { guard } of [guarded("free", undefined), guarded(undefined)]) {
			await said(guard);
			assert.equal(await said(guard), undefined);
		}
	});

	it("is asked for again where the server is only starting, as after a restart of Pi", async () => {
		const { guard, asked } = guarded(undefined, undefined, undefined, "chat");
		assert.match((await said(guard))!, TICKET);
		assert.equal(asked(), 4);
	});

	it("waits five seconds once only for a server that hangs, and goes by it again once it is back", async () => {
		let isBack = false;
		const hangs = (asked: Context) =>
			new Promise<Standing>((done, stop) => {
				if (isBack) done("chat");
				asked.abortSignal?.addEventListener("abort", () => stop(asked.abortSignal?.reason));
			});
		const guard = new Guard(hangs);
		const first = await timed(() => said(guard));
		assert.ok(first.ms > 4900 && first.ms < 6000 && first.said === undefined, `${first.ms}`);
		const next = await timed(() => said(guard));
		assert.ok(next.ms < 2000 && next.said === undefined, `${next.ms}`);
		isBack = true;
		await comes("the refusal", async () => TICKET.test((await said(guard)) ?? ""));
	});

	it("leaves no question behind that is asked for ever", async () => {
		const { guard, asked } = guarded(undefined);
		assert.equal(await said(guard), undefined);
		await pause(1000);
		const before = asked();
		await pause(1000);
		assert.equal(asked(), before);
	});

	it("doesn't wait long for a server that hangs where it is known already", async () => {
		let turn = 0;
		const guard = new Guard(async () => {
			turn += 1;
			if (turn > 1) await pause(20_000, undefined, { ref: false });
			return "free";
		});
		await said(guard);
		assert.ok((await timed(() => said(guard))).ms < 2000);
	});

	it("still hears a server that is slow, also after a call that got no answer", async () => {
		let isThere = false;
		const guard = new Guard(async () => {
			if (!isThere) throw new ChordError({ code: "unavailable", message: "no server" });
			await pause(400);
			return "chat";
		});
		assert.equal(await said(guard), undefined);
		isThere = true;
		await comes("the refusal", async () => TICKET.test((await said(guard)) ?? ""));
	});

	it("reports a real fault once, also where the server was only away before", async () => {
		const reports: string[] = [];
		const { error: before } = console;
		console.error = (...given: unknown[]) => void reports.push(given.map(String).join(" "));
		try {
			let turn = 0;
			const guard = new Guard(async () => {
				turn += 1;
				throw turn < 3
					? new ChordError({ code: "unavailable", message: "no server" })
					: new Error("the store is broken");
			});
			await said(guard);
			await said(guard);
			await pause(1000);
		} finally {
			console.error = before;
		}
		assert.equal(reports.filter((each) => each.includes("the store is broken")).length, 1, reports.join("\n"));
	});
});

async function timed(act: () => Promise<string | undefined>) {
	const began = performance.now();
	const answer = await act();
	return { said: answer, ms: performance.now() - began };
}
