// The session that answers a question, in a project whose chats hand their work to the factory: it is the factory's own and no
// chat, so it keeps its tools. In Pi itself nobody would notice, since chats there stay as they are.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { type TypedPath, until } from "@earendil-works/pi-roam/v1";
import { projectWithAFactory } from "./in-a-project.ts";
import { issue, nothing, resultsOf, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

it("the session that answers hands its answer in, and has no part in the factory's own work", async () => {
	const folder = world.clones as TypedPath;
	const { factory } = await projectWithAFactory(world, { machine: world.machine, folder });
	const question = { question: "In cart.py or in a file of its own?", take: "There.", about: "how it is built" };
	const advice = { answer: "In cart.py.", why: "It is short.", place: "cart.py", only_how_it_is_built: true };
	const ticket = JSON.stringify({ title: "Another one", text: "Build it.", repositories: "all" });
	const { provider, model } = await world.model([
		{ tool: "souliane__factory__question__ask", input: question },
		"I wait.",
		{ tool: "bash", input: { command: "echo GOES ON" } },
		"Done.",
	]);
	const answering = await world.model([
		{ tool: "bash", input: { command: "git ls-files" } },
		{ tool: "codemode", input: { code: `return await tools.souliane__factory__factory__create_ticket(${ticket});` } },
		{ tool: "souliane__factory__advice__answer", input: advice },
		"Answered.",
	]);
	await world.with(factory, async (held, ctx) => {
		await held.changeSettings!({ model: answering, chatsHandOver: true }, ctx);
		await held.changeStep!({ step: "code", model: { provider, model } }, ctx);
	});
	await world.knows(factory, false);
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
		{ answer: { ...nothing, items: [item] } },
	);
	await world.only(factory, "code");
	const [line] = await world.board(factory, "the builder", ([row]) => (row?.building ?? null) !== null);
	const entries = await world.transcript(line!.building!, "the answer", (now) => resultsOf(now).length >= 2);
	assert.match(resultsOf(entries)[1]!, /GOES ON/);
	assert.match(entries.map(textOf).join("\n"), /The answer: In cart\.py\./);
	await world.cards(0);
	const { rows } = await world.with(factory, (held, ctx) => until(held.tickets!, () => true, ctx));
	assert.deepEqual(rows, [], "it wrote no ticket");
});
