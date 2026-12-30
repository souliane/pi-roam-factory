// A project of the person's with a factory in it, as most people have it: there chats hand their work to the factory.

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach } from "node:test";
import {
	type SessionId,
	sessionOf,
	ThingsList,
	type TypedPath,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { FactoryPlace } from "../place.ts";
import { SHOP, type Step, World } from "./kit.ts";

export type Factory = { readonly workspace: WorkspaceId; readonly factory: FactoryId };
export type Location = { readonly machine: MachineId; readonly folder: TypedPath };

/** Gives each test of the calling file a world of its own, with the person's shop in a folder. */
export function shopForEachTest(opened: (world: World, folder: string) => void): void {
	let world: World | undefined;
	beforeEach(async () => {
		world = await World.open();
		const folder = join(world.clones, "shop");
		mkdirSync(folder);
		writeFileSync(join(folder, "cart.py"), "TOTAL = 0\n");
		opened(world, folder);
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});
}

export function projectWithAFactory(world: World, location: Location): Promise<Factory> {
	return world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
		const project = { kind: Project.name, name: "Shop", input: { folder: location.folder } };
		const { workspace } = await pi.makeWorkspace!(project, ctx);
		world.home = workspace;
		const place = await ctx.get(Workspace, { workspace });
		await until(place.state, () => place.makeThing !== undefined, within("Make there", ctx));
		const input = { location, repositories: [SHOP] };
		const { thing } = await place.makeThing!({ kind: FactoryKind.name, name: "Factory", input }, ctx);
		return { workspace, factory: thing as FactoryId };
	});
}

/** A factory in a place of its own. */
export function placeOfAFactory(world: World, location: Location): Promise<Factory> {
	return world.as(async (ctx) => {
		const pi = await ctx.get(Workspace, { workspace: world.pi });
		await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
		const input = { location, repositories: [SHOP], preset: "off" };
		const { workspace } = await pi.makeWorkspace!({ kind: FactoryPlace.name, name: "Factory", input }, ctx);
		world.home = workspace;
		const { list } = await ctx.get(ThingsList, { workspace, kind: FactoryKind.name, from: "" });
		const { rows } = await until(list, (now) => now.rows.length > 0, within("the factory there", ctx));
		return { workspace, factory: rows[0]!.thing as FactoryId };
	});
}

/** A chat of the person's in `workspace`, at work in `location` on `model`, told to go. */
export async function chatIn(
	world: World,
	workspace: WorkspaceId,
	location: Location,
	model: ModelChoice,
): Promise<SessionId> {
	const session = await world.as(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace });
		await until(place.state, () => place.makeWorkspace !== undefined, within("Make there", ctx));
		const input = { location: { kind: "folder", location }, model } as const;
		return sessionOf(
			(await place.makeWorkspace!({ kind: SessionWorkspace.name, name: "Chat", input }, ctx)).workspace,
		);
	});
	await world.say(session, "Go.");
	return session;
}

export const bash = (command: string): Step => ({ tool: "bash", input: { command } });
export const script = (code: string): Step => ({ tool: "codemode", input: { code } });
export const CLOSED =
	/is closed here: in this project the factory changes the code\. Write it a ticket with souliane__factory__factory__create_ticket/;
