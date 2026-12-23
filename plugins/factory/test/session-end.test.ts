// The end of a session on a real server: out of the lists, then gone with all that is its own.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import {
	MachineConnections,
	type MachineHost,
	reachMachine,
	scratchRootOf,
} from "@earendil-works/pi-roam/v1/server/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { archiveSession, removeSession } from "../../shared/session-end.ts";
import { CodeKind } from "../reports.ts";
import { World } from "./kit.ts";

let world: World;
let host: ServerRuntime["host"];
let machine: MachineHost;
beforeEach(async () => {
	world = await World.open();
	host = world.server.host;
	machine = (await host.root(
		async (ctx) => reachMachine(await ctx.get(Things, {}), await keep(), world.pi, world.machine, ctx),
		context,
	))!;
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const keep = async () => (await host.registry(MachineConnections, context)).value;

/** A session as the factory makes it, with its report thing and an uploaded file. */
async function session(): Promise<SessionId> {
	const by = { kind: "person", person: world.owner.person } as const;
	const made = await host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const { workspace } = await makeWorkspace(
			things,
			SessionWorkspace,
			{ workspace: world.pi, name: "Build #7", input: {}, by },
			ctx,
		);
		await makeThing(things, CodeKind, { workspace, name: "Report", input: {}, by }, ctx);
		return sessionOf(workspace);
	}, context);
	mkdirSync(join(machine.uploads, made), { recursive: true });
	writeFileSync(join(machine.uploads, made, "basket.png"), "x");
	return made;
}

const lines = (id: SessionId) =>
	host.root(async (ctx) => (await ctx.get(Things, {})).archivedOf({ workspaces: [id] }, ctx), context);

const remove = async (id: SessionId) =>
	removeSession(
		host,
		await keep(),
		{ session: id, person: world.owner.person, workspace: world.pi, machine: world.machine },
		context,
	);

it("is out of the lists at once, and a second time changes nothing", async () => {
	const id = await session();
	await archiveSession(host, id, context);
	await archiveSession(host, id, context);

	assert.deepEqual(await lines(id), [{ workspace: id, archived: true }]);
	assert.equal(await world.sessions(), 0);
	assert.equal(existsSync(join(machine.uploads, id, "basket.png")), true);
});

it("is gone with its uploads, archived or not, and the others stay", async () => {
	const [archived, live, other] = [await session(), await session(), await session()];
	await archiveSession(host, archived, context);
	for (const id of [archived, live, live]) await remove(id);
	await archiveSession(host, live, context);

	for (const id of [archived, live]) {
		assert.deepEqual(await lines(id), []);
		assert.equal(existsSync(join(machine.uploads, id)), false);
	}
	assert.deepEqual(await lines(other), [{ workspace: other, archived: false }]);
	assert.deepEqual(readdirSync(join(machine.uploads, other)), ["basket.png"]);
});

it("leaves a scratch folder that somebody put something into", async () => {
	const [empty, used] = [await session(), await session()];
	const scratch = (id: SessionId) => join(scratchRootOf(machine), id);
	for (const id of [empty, used]) mkdirSync(scratch(id), { recursive: true });
	writeFileSync(join(scratch(used), "notes.md"), "mine");
	for (const id of [empty, used]) await remove(id);

	assert.equal(existsSync(scratch(empty)), false);
	assert.equal(existsSync(join(scratch(used), "notes.md")), true);
});

it("removes nothing when there is no session", async () => {
	for (const none of ["", "..", "a/b"]) await assert.rejects(remove(none as SessionId), /no session to remove/);
});
