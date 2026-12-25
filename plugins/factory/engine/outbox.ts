// The repository the engine sends from. A session writes into the same clone as the engine does: its branches of origin, its
// replaced objects and its settings are what a session made of them. So this one is the engine's alone. It has the clone's
// objects, which nobody can change under their names, and nothing else of it.

import { git, writeText } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

export type Place = {
	/** The factory's clone, which holds the branches of its sessions. */
	readonly clone: string;
	/** Where the repository is on GitHub, from what GitHub said and never from the clone, such as `https://github.com/acme/shop`. */
	readonly address: string;
};

/** What git says to `args`, without the ends of its lines. */
export type Ask = (...args: readonly string[]) => Promise<string>;

export type Outbox = {
	readonly folder: string;
	readonly ask: Ask;
	/** The newest commit of the base, as GitHub has it now. */
	readonly base: string;
};

/** How the outbox calls GitHub's repository. */
export const GITHUB = "github";

/** Opens it, made where there is none, with the branch `base` as it is on GitHub now. */
export async function openOutbox(run: RunProgram, { clone, address }: Place, base: string): Promise<Outbox> {
	const inClone = asking(run, clone);
	const common = await inClone("rev-parse", "--path-format=absolute", "--git-common-dir");
	const folder = `${common}/factory-outbox`;
	await inClone("init", "--quiet", "--bare", "--template=", folder);
	await writeText(run, `${folder}/objects/info/alternates`, `${common}/objects\n`);
	// Said by name, since a person's settings may keep git from taking a bare repository for one.
	const ask: Ask = (...args) => inClone(`--git-dir=${folder}`, ...args);
	await ask("config", `remote.${GITHUB}.url`, address);
	// A private repository answers nobody who isn't signed in, and gh is. A person's own ways of signing in come first.
	await ask("config", "credential.https://github.com.helper", "!gh auth git-credential");
	for (const way of [[], ["--push"]]) mustLeadTo(await ask("remote", "get-url", ...way, GITHUB), address);
	const known = `refs/heads/${base}`;
	await ask("fetch", "--quiet", "--no-tags", GITHUB, `+${known}:${known}`);
	return { folder, ask, base: await ask("rev-parse", known) };
}

/** A person's own settings may turn an address, such as to go there by SSH: then it is still the same repository. */
function mustLeadTo(where: string, address: string): void {
	const [, name = address] = /([^/:]+\/[^/:]+)$/.exec(plain(address)) ?? [];
	const there = plain(where);
	if (there.endsWith(`/${name}`) || there.endsWith(`:${name}`)) return;
	throw new Trouble(`git on this machine would go to another place than ${address}. Look at its url settings.`);
}

function plain(address: string): string {
	return address
		.toLowerCase()
		.replace(/\/+$/, "")
		.replace(/\.git$/, "");
}

export function asking(run: RunProgram, folder: string): Ask {
	return async (...args) => (await git(run, folder, ...args)).trim();
}
