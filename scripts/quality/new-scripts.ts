// A new script in a package.json takes nothing from the checks, nor does a new version of the package. A patch can't tell
// that from a second "test" that replaces the first, so both versions of the file are compared whole.

import { isDeepStrictEqual } from "node:util";
import type { ChangedFile } from "../../plugins/factory/engine/weakened.ts";

type Package = { readonly version?: string; readonly scripts?: Readonly<Record<string, string>> };

/** Reads a file as it was before the change, and as it is after. */
export type Versions = Readonly<Record<"before" | "after", (name: string) => string>>;

/** `files` without each package.json that only got new scripts, and perhaps a new version. */
export function besidesNewScripts(files: readonly ChangedFile[], { before, after }: Versions): readonly ChangedFile[] {
	return files.filter(
		({ name, status }) =>
			!(/(^|\/)package\.json$/.test(name) && status === "modified" && onlyNewScripts(before(name), after(name))),
	);
}

export function onlyNewScripts(before: string, after: string): boolean {
	const was: Package = JSON.parse(before);
	const is: Package = JSON.parse(after);
	const old = was.scripts ?? {};
	const added = Object.keys(is.scripts ?? {}).filter((name) => !Object.hasOwn(old, name));
	const kept = Object.fromEntries(Object.entries(is.scripts ?? {}).filter(([name]) => !added.includes(name)));
	return (
		added.length > 0 &&
		!added.some(runsByItself) &&
		isDeepStrictEqual({ ...is, version: "", scripts: kept }, { ...was, version: "", scripts: old })
	);
}

/** npm runs it unasked: before or after another script, or when packages are installed. */
function runsByItself(name: string): boolean {
	return /^(pre|post)|^(install|dependencies)$/.test(name);
}
