// The list as a session's agent uses it, through scripts: the first item makes the list, the agent is always told what
// is open, and nothing is done without what shows it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let t: TestServer;
let h: TestHarness;
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	h = await testHarness(t, { plugins: [ROOT] }, context);
});
afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		await t?.close(context);
	}
});

/** What the script `code` answered, or the words of its failure. */
async function ran(code: string): Promise<string> {
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await h.ask("Go on.", context)).status, "done");
	return h.results().at(-1)!.text;
}

it("the agent keeps the list, and is told of it in every request", async () => {
	const added = await ran(
		'return await tools.souliane__todo__list__add({ items: [{ text: "Merge the store", state: "working", who: "core" }, { text: "Write it down" }] });',
	);
	assert.match(added, /"items":\s*\[\s*1,\s*2\s*\]/);

	const refused = await ran(
		'try { await tools.souliane__todo__list__change({ changes: [{ item: 1, state: "done" }] }); return "taken"; } catch (error) { return String(error); }',
	);
	assert.match(refused, /item 1 is done only with/i);
	assert.match(h.sections().get("todo") ?? "", /\n1 \[working, core\] Merge the store\n2 \[open\] Write it down\n/);

	const changed = await ran(
		'await tools.souliane__todo__list__change({ changes: [{ item: 2, state: "waits", waitsFor: "the logo" }] }); return "taken";',
	);
	assert.match(changed, /taken/);
	assert.match(h.sections().get("todo") ?? "", /\n2 \[waits\] Write it down; waits for the logo\n/);

	// A session from before `done` went may still call it.
	const gone = await ran(
		'try { await tools.souliane__todo__list__done({}); return "taken"; } catch (error) { return String(error); }',
	);
	assert.match(gone, /souliane__todo__list__done does not exist/);
	assert.match(await ran('return await api("souliane__todo__list__change");'), /not that somebody said so/);
	await ran(
		'return await tools.souliane__todo__list__change({ changes: [{ item: 1, state: "done", proof: "commit 1a2b3c4" }] });',
	);
	const read = await ran("return await tools.souliane__todo__list__read({ done: true });");
	assert.match(read, /commit 1a2b3c4/);
	assert.doesNotMatch(read, /doneWhen|changedAt/, "nothing empty");
	assert.doesNotMatch(h.sections().get("todo") ?? "", /Merge the store/);
});
