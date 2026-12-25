// A project of the person's with a factory in it, as most people have it: there chats hand their work to the factory.

import { type TypedPath, until, Workspace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { SHOP, type World } from "./kit.ts";

export type Factory = { readonly workspace: WorkspaceId; readonly factory: FactoryId };

export function projectWithAFactory(
	world: World,
	location: { readonly machine: MachineId; readonly folder: TypedPath },
): Promise<Factory> {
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
