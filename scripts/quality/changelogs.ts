// What a published version brought stands as it was published: a changelog's section may not change once its version has a
// tag. What is new goes under `[Unreleased]`.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pluginFolders, ROOT } from "./repository.ts";

/** What stands under `version` in a changelog, also where it has the heading twice; `""`: nothing, or no such heading. */
export function sectionOf(changelog: string, version: string): string {
	const parts = changelog.split(/^## /m).slice(1);
	const own = parts.filter((part) => part.startsWith(`[${version}]`));
	return own.map((part) => part.slice(part.indexOf("\n") + 1).trim()).join("\n## ");
}

/** A sentence when `now` says something else of `version` than `published` did; `null`: it doesn't. */
export function rewritten(name: string, version: string, published: string, now: string): string | null {
	return sectionOf(published, version) === sectionOf(now, version)
		? null
		: `${name}: [${version}] is published, and its section may not change. What is new goes under "## [Unreleased]" at the top.`;
}

/** What git answers in `folder`; `null`: it can't. */
function answered(folder: string, ...args: readonly string[]): string | null {
	const { status, stdout } = spawnSync("git", args, { cwd: folder, encoding: "utf8" });
	return status === 0 ? stdout : null;
}

/** How many published versions the changelogs `names` in `folder` were compared with, and what is wrong. */
export function compared(folder: string, names: readonly string[]) {
	const tags = (answered(folder, "tag", "--list", "v*.*.*") ?? "").split("\n").filter((tag) => tag !== "");
	const faults = names.flatMap((name) => {
		const now = existsSync(join(folder, name)) ? readFileSync(join(folder, name), "utf8") : "";
		return tags.flatMap((tag) => {
			const published = answered(folder, "show", `${tag}:${name}`);
			return published === null ? [] : (rewritten(name, tag.slice(1), published, now) ?? []);
		});
	});
	return { versions: tags.length, faults };
}

if (import.meta.main) {
	const { versions, faults } = compared(
		ROOT,
		(await pluginFolders()).map((folder) => `${folder}/CHANGELOG.md`),
	);
	const none = "No version has a tag in this clone, so no changelog could be compared.";
	console.log(versions === 0 ? none : `The changelogs, compared with ${versions} published versions.`);
	for (const fault of faults) console.error(fault);
	console.error(`Found ${faults.length} errors.`);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
