// Which packages may be used: exact versions, and none newer than a week, since a stolen release is usually found by
// then.

export const REGISTRY = "https://registry.npmjs.org/";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Pi Roam's own packages: the plugins run inside it anyway, and they are made for its newest version. */
const PLATFORM = "@earendil-works/";

export function isTooNew(name: string, published: string | undefined, now: number): boolean {
	if (name.startsWith(PLATFORM)) return false;
	return published === undefined || !(Date.parse(published) <= now - WEEK_MS);
}

/** What a package.json asks for in no exact version. A plugin's range of Pi Roams (`peerDependencies`) is meant as one. */
export function inexact(wanted: Readonly<Record<string, string>>): readonly string[] {
	return Object.entries(wanted)
		.filter(([, version]) => !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))
		.map(([name, version]) => `${name}@${version}`);
}
