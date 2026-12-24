// The worker's pure parts, with no server: the always-installed rule's two halves called as Durable calls them (the
// prompt section and the `beforeTool` gate on Things' own ask, which act only while the agent can call ours), and which
// entries count as a person's words. The tools with an agent and a server: `e2e.test.ts`.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Agent, HookApi, ToolHookCall, ToolHooks } from "@earendil-works/pi-durable";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { ANSWER_LEAD } from "../answer.ts";
import { ASK_TOOL, InboxAnswer, OPEN_TOOL, SETTLE_TOOL, WITHDRAW_TOOL } from "../contract.ts";
import { askRule, BUILT_IN_ASK, isBuiltInAsk, REFUSAL, RULE_TEXT } from "../inbox-rule.ts";
import { saidByPerson } from "../tools.ts";

describe("the rule's section", () => {
	const section = askRule().sections![0]!;
	const rendered = (names: readonly string[]) =>
		section.render({ agent: agentCalling(names) } as never, context) as string | undefined;

	it("is the ask-inbox section", () => {
		assert.equal(section.key, "ask-inbox");
	});

	it("tells the agent to ask through our tool while the tool is callable", () => {
		const text = rendered([ASK_TOOL, "bash"]);
		assert.equal(text, RULE_TEXT);
		assert.ok(text?.includes(ASK_TOOL), "names our tool");
		assert.ok(text?.includes(BUILT_IN_ASK), "names the built-in ask it refuses");
		assert.ok(text?.includes("choices"), "says what the tool takes");
	});

	it("tells the agent that an answer comes later, and to settle one given in the chat, never on a guess", () => {
		const text = rendered([ASK_TOOL])!;
		assert.ok(text.includes(ANSWER_LEAD), "names the message an answer comes as");
		assert.ok(text.includes(SETTLE_TOOL) && text.includes(OPEN_TOOL), "names both tools");
		assert.match(text, /never settle on a guess/);
	});

	it("tells the agent to take back at once what nobody has to answer any more", () => {
		assert.ok(rendered([ASK_TOOL])!.includes(`any more, take it back at once with \`${WITHDRAW_TOOL}\``));
	});

	it("tells the agent to write what has an address as a link", () => {
		assert.match(rendered([ASK_TOOL])!, /\[words\]\(https:/);
	});

	it("tells the agent that what stands between backticks can be copied", () => {
		assert.match(rendered([ASK_TOOL])!, /between backticks to copy/);
	});

	it("says nothing while the tool is not callable", () => {
		assert.equal(rendered(["bash", BUILT_IN_ASK]), "");
		assert.equal(rendered([]), "");
	});
});

describe("the gate on Things' own ask", () => {
	const gate = askRule().hooks![0]!;
	const { beforeTool } = gate.handlers as Pick<ToolHooks, "beforeTool">;
	const call = (name: string): ToolHookCall => ({
		type: "toolCall",
		id: "c1",
		name,
		arguments: { question: "Which?", choices: ["a", "b"] },
	});
	/** The hook reads only the agent's callable tools. */
	const api = (names: readonly string[]) => ({ agent: async () => agentCalling(names) }) as unknown as HookApi;

	it("is a gate on tool calls", () => {
		// Registered for the tool task: the same key `hook(ToolTask, …)` gives any gate.
		assert.equal(gate.task, hook(ToolTask, {}).task);
		assert.equal(typeof beforeTool, "function");
	});

	it("blocks the built-in ask, naming ours, while our tool is callable", async () => {
		const verdict = await beforeTool(call(BUILT_IN_ASK), api([ASK_TOOL, BUILT_IN_ASK]), context);
		assert.deepEqual(verdict, { block: REFUSAL });
		assert.ok(REFUSAL.includes(ASK_TOOL), "the refusal tells the agent which tool to use");
	});

	it("passes the built-in ask once our tool is not callable", async () => {
		assert.equal(await beforeTool(call(BUILT_IN_ASK), api([BUILT_IN_ASK, "bash"]), context), undefined);
		assert.equal(await beforeTool(call(BUILT_IN_ASK), api([]), context), undefined);
	});

	it("passes every other call, ours and the elevation tools among them", async () => {
		for (const name of [ASK_TOOL, "bash", "ask_elevation", "ask_sign_in", "request", "pi__things__workspace__things"])
			assert.equal(await beforeTool(call(name), api([ASK_TOOL, BUILT_IN_ASK]), context), undefined, name);
	});

	it("reads only the call's name: a call of ours is never refused for its arguments", async () => {
		assert.ok(isBuiltInAsk({ name: BUILT_IN_ASK }));
		assert.ok(!isBuiltInAsk({ name: ASK_TOOL }));
		assert.equal(BUILT_IN_ASK, "pi__things__workspace__ask");
	});
});

describe("a person's words", () => {
	const person = { kind: "person", person: "p1", name: "Ann" };
	const typed = (author: object) => ({ kind: "pi.harness.input", data: { author } }) as never;
	const drawn = (kind: string, author: object) => ({ kind, data: { harness: "drawn", author, drawn: {} } }) as never;

	it("are a message they typed or sent from a widget", () => {
		assert.ok(saidByPerson(typed(person)));
		assert.ok(saidByPerson(drawn("acme.widget.send", person)));
	});

	it("are not an answer they gave on another card", () => {
		assert.ok(!saidByPerson(drawn(InboxAnswer.kind, person)));
	});

	it("are not another agent's, a subagent's or a plugin's input, nor the agent's own entries", () => {
		for (const author of [
			{ kind: "agent", session: "s1", name: "baker" },
			{ kind: "subagent", conversation: "9", name: "probe", outcome: "answered" },
			{ kind: "conversation", conversation: "1", name: "main", main: true },
			{ kind: "plugin", plugin: "acme.ci", name: "CI" },
		])
			assert.ok(!saidByPerson(typed(author)), JSON.stringify(author));
		assert.ok(!saidByPerson({ kind: "pi.assistant" } as never));
		assert.ok(!saidByPerson({ kind: "pi.tool-result", data: { diagnostics: [] } } as never));
	});
});

/** A stand-in agent whose callable tools have the names: what the section and the gate read of it. */
function agentCalling(names: readonly string[]): Agent {
	return { callable: names.map((name) => ({ name })) } as unknown as Agent;
}
