// The folder a run's session puts its passing files in, such as pages it downloads. It goes when the run is over. It lies
// among the session's uploads: so what a crash leaves of it goes with the session.

import { type Ctx, type PiRoamPrincipal, reportError } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import type { RunLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;
type At = Pick<RunLine, "workspace" | "session" | "machine">;

/** Makes the folder, unless it is there, and answers its path; `undefined`: its machine can't be reached now. */
export async function makeFolder(keep: MachineKeep, at: At, ctx: Own): Promise<string | undefined> {
	const found = await folderOf(keep, at, ctx);
	if (found === undefined) return undefined;
	const made = await found.env.createDir(found.path, { recursive: true }, ctx);
	if (!made.ok) throw new Error(`There is no place for its files: ${made.error.message}`);
	return found.path;
}

/** Removes the folder with all in it. That it can't is no fault of the run: then it goes with the session. */
export async function dropFolder(keep: MachineKeep, at: At, ctx: Own): Promise<void> {
	const found = await folderOf(keep, at, ctx);
	const removed = await found?.env.remove(found.path, { recursive: true, force: true }, ctx);
	if (removed?.ok === false) reportError("souliane.loops: the files of a run stayed", removed.error, ctx);
}

async function folderOf(keep: MachineKeep, { workspace, session, machine }: At, ctx: Own) {
	const reached = await reachMachine(await ctx.get(Things, {}), keep, workspace, machine, ctx);
	return reached && { env: reached.env, path: `${reached.uploads}/${session}/run` };
}
