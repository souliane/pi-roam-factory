// Reading only what lies in a session's worktree: a path is followed to where it really leads, through every link.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";

/** A session's worktree, on its machine. */
export type Folder = {
	readonly env: Pick<ExecutionEnv, "canonicalPath" | "fileInfo" | "readBinaryFile">;
	readonly path: string;
};

/** Where `path` really is, once that is in `folder`. */
export async function insideFolder(
	env: Pick<ExecutionEnv, "canonicalPath">,
	folder: string,
	path: string,
	context: Context,
): Promise<string> {
	if (path.startsWith("/") || path.startsWith("~") || path.includes("\0"))
		throw refused("`path` goes from the worktree on, such as `src/cart.py`.");
	const root = await env.canonicalPath(folder, context);
	if (!root.ok) throw refused("The worktree can't be read.");
	const real = await env.canonicalPath(`${root.value}/${path}`, context);
	if (!real.ok) throw refused(`There is no ${path} in the change's worktree.`);
	if (real.value !== root.value && !real.value.startsWith(`${root.value}/`))
		throw refused(`${path} leads out of the change's worktree. That may be a finding.`);
	if (/^\/\.git(\/|$)/i.test(real.value.slice(root.value.length)))
		throw refused(`${path} is git's own, not the change's.`);
	return real.value;
}

export function refused(why: string) {
	return invalid("args", why);
}

/** Its size is asked for first: a whole disk could stand there. `tooLarge`: what is wrong with more than `most` bytes. */
export async function fileIn(
	{ env, path: folder }: Folder,
	path: string,
	{ most, tooLarge }: { readonly most: number; readonly tooLarge: string },
	ctx: Context,
): Promise<Uint8Array> {
	const real = await insideFolder(env, folder, path, ctx);
	const info = await env.fileInfo(real, ctx);
	if (!info.ok || info.value.kind !== "file") throw refused(`${path} is no file.`);
	if (info.value.size > most) throw refused(`${path} is larger than ${tooLarge}`);
	const read = await env.readBinaryFile(real, ctx);
	if (!read.ok) throw refused(`${path} can't be read.`);
	return read.value;
}
