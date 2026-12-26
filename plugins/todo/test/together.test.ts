// The list on a whole server with real sessions: a subagent says how its own item goes and touches no other, and the
// list is still there, whole, after a restart.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { type Item, TodoKind } from "../contract.ts";
import { sessionTaking } from "./session-kit.ts";
import "../../shared/test/on-disk.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let server: TestServer | undefined;
afterEach(async () => {
	await server?.close(context);
	server = undefined;
});

it("a subagent says how its own item goes, and touches no other; all of it outlives a restart", async () => {
	server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	const boss = await owner(server, context);
	const report = (item: number) =>
		`await tools.souliane__todo__list__report({ item: ${item}, state: "done", proof: "seen" }).catch(() => {});`;
	const { session } = await sessionTaking(server, boss, [
		{
			script:
				'return await tools.souliane__todo__list__add({ items: [{ text: "Its own", who: "helper" }, { text: "Another", who: "core" }] });',
		},
		{ script: 'return await tools.pi__subagents__tools__spawn({ name: "helper", task: "Do it.", wait: true });' },
		// The subagent's, while the main agent waits for it.
		{ script: `${report(2)} ${report(1)}` },
		"Done.",
	]);
	await server.host.root(async (ctx) => {
		const author = { kind: "person", person: boss.person, name: boss.name } as const;
		await (await ctx.get(SessionControl, { session })).send(
			{ text: "Hand it out.", author, requestId: uuidv7() },
			ctx,
		);
	}, context);
	const items = await itemsOf(server, boss, session);
	assert.deepEqual(
		items.map(({ state, proof }) => [state, proof]),
		[
			["done", "seen"],
			["open", ""],
		],
	);
	assert.equal(items[0]!.from?.session, session);
	server = await server.restart(context);
	assert.deepEqual(await itemsOf(server, boss, session), items);
});

/** The list of `session` once its first item is done, as its person sees it. */
async function itemsOf(at: TestServer, who: PagePerson, session: SessionId): Promise<readonly Item[]> {
	return (await at.client(who, context)).root(async (ctx) => {
		const lists = await ctx.get(ThingsList, { workspace: session, kind: TodoKind.name, from: "" });
		const { rows } = await until(lists.list, (now) => now.rows.length > 0, within("the agent's list", ctx));
		const held = await ctx.get(TodoKind.contract, { workspace: session, thing: idOf(TodoKind, rows[0]!)! });
		return until(held.items!, (now) => now[0]?.state === "done", within("the subagent's report", ctx));
	}, context);
}
