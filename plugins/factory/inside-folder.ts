// Reading only what lies in a session's worktree: a path is followed to where it really leads, through every link.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";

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
