// Choosing a folder on a machine: whoever does it must be allowed to use that machine.

import {
	type Caller,
	type Ctx,
	type FolderPath,
	invalid,
	type PiRoamPrincipal,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { Location, LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { Things } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	machineAnswer,
	machineAvailable,
	placedLocation,
} from "@earendil-works/pi-roam/v1/server/environments";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { isClosed, letDown } from "./fence/close.ts";
import { messages } from "./messages.ts";
import { NO_PLACE } from "./texts.ts";

/** `location` as its machine spells it, once `caller` may use that machine. */
export async function usable(
	workspace: WorkspaceId,
	location: LocationInput,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Location> {
	const things = await ctx.get(Things, {});
	const { machine } = location;
	const answer = await machineAnswer(things, workspace, machine, caller, ctx);
	if (answer === undefined && (await isClosed(workspace, ctx))) {
		// It is there above the closed place: who may use it there may choose it here.
		const { parent } = await until((await ctx.get(Workspace, { workspace })).info, () => true, ctx);
		const above = parent === null ? undefined : await machineAnswer(things, parent, machine, caller, ctx);
		checkMachine(machine, caller, above);
		await letDown(workspace, [machine], ctx);
	} else checkMachine(machine, caller, answer);
	return placedLocation(workspace, location, ctx);
}

/** The folder new sessions start in at `workspace`, when there is one and `caller` may use its machine. */
export async function startFolder(
	workspace: WorkspaceId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<{ machine: MachineId; folder: FolderPath } | undefined> {
	const { location } = await nearestDefaults(workspace, ctx);
	if (location?.kind !== "folder") return undefined;
	const answer = await machineAnswer(await ctx.get(Things, {}), workspace, location.location.machine, caller, ctx);
	return answer !== undefined && machineAvailable(caller, answer) ? location.location : undefined;
}

export function noMachine() {
	return invalid("args", `souliane.factory: ${NO_PLACE}`, {
		message: messages.message("noMachine"),
	});
}
