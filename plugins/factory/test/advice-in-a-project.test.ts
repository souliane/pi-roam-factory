// The session that answers a question, of a factory in a project: it is the factory's own and no chat, so it keeps its tools
// where chats hand their work over, and nothing a person wrote for the project reaches it where the repository is public. In
// Pi itself nobody would notice, since chats there stay as they are and what a person wrote there reaches no session.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { RolePlaces, sessionOf, type TypedPath, until, Workspace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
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
	const said = { answer: "In cart.py.", why: "It is short.", place: "cart.py" };
	const advice = { ...said, settled_by: "how it is built here" };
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

/** A rule of the person's own, for the place `workspace` alone. */
function tellThePlace(workspace: WorkspaceId): Promise<unknown> {
	return world.as(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace });
		await until(place.state, () => place.makeThing !== undefined, within("Make there", ctx));
		const input = { text: "PLACE-RULE: name my customers." };
		return place.makeThing!({ kind: InstructionsKind.name, name: "Here", input }, ctx);
	});
}

/** The session that was started to answer a question. */
function answering() {
	const isIt = ({ name }: { readonly name: string }) => name.startsWith("Answer a question");
	const places = { under: world.pi, kind: SessionWorkspace.name, containers: false, makes: "", activity: false };
	return world.as(async (ctx) => {
		const { list } = await ctx.get(RolePlaces, places);
		const { rows } = await until(list, (now) => now.rows.some(isIt), within("the one that answers", ctx));
		return sessionOf(rows.find(isIt)!.workspace);
	});
}

for (const isPublic of [true, false])
	it(`what a person wrote for the place ${isPublic ? "doesn't reach" : "reaches"} the session that answers: public ${isPublic}`, async () => {
		world.engine.isPublic = isPublic;
		const folder = world.clones as TypedPath;
		const { factory, workspace } = await projectWithAFactory(world, { machine: world.machine, folder });
		await tellThePlace(workspace);
		// It reads on and on, so it is still there to be looked at.
		const reads = Array.from({ length: 30 }, () => ({ tool: "bash", input: { command: "git log" } }));
		const model = await world.model([...reads, "Late."]);
		const question = { question: "In cart.py or in a file of its own?", take: "There.", about: "how it is built" };
		const ask = { tool: "souliane__factory__question__ask", input: question };
		const { provider, model: asking } = await world.model([ask, "I wait."]);
		await world.with(factory, async (held, ctx) => {
			await held.changeSettings!({ model }, ctx);
			await held.changeStep!({ step: "code", model: { provider, model: asking } }, ctx);
		});
		await world.knows(factory, isPublic);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		const entries = await world.transcript(await answering(), "an answer", (now) =>
			now.some(({ kind }) => kind === "pi.assistant"),
		);
		const words = ["PLACE-RULE", "Everybody can read what you hand in"];
		const found = words.filter((word) => JSON.stringify(entries).includes(word));
		assert.deepEqual(found, [words[isPublic ? 1 : 0]]);
	});
