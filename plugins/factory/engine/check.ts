// Is everything there that the factory needs for this repository? What it may make itself, the label, it makes.

import { agentsUserWarning } from "./agents-user.ts";
import { canUploadFiles, knowsGitleaks, whyGitIsTooOld } from "./gh.ts";
import { knowsLabel, makeLabel, protectionOf, readFileNames, readRepository } from "./github.ts";
import { readMarks } from "./look-twice.ts";
import { showsOnGitHub } from "./pictures.ts";
import type { RunProgram } from "./run.ts";
import { LOOK_TWICE, reachingNothing } from "./sensitive.ts";
import type { CheckInput, CheckOutput, Warn } from "./shapes.ts";
import type { Repository } from "./things.ts";
import { Trouble } from "./trouble.ts";
import { Clone } from "./worktree.ts";

export async function check(
	run: RunProgram,
	{ repository: name, folder, settings, pi }: CheckInput,
): Promise<CheckOutput> {
	const repository = await readRepository(run, name);
	const warnings: Warn[] = [];
	const oldGit = await whyGitIsTooOld(run);
	if (oldGit !== null) warnings.push({ text: oldGit, url: "https://git-scm.com/downloads" });
	const clone = new Clone(run, repository, folder);
	// What an old git says of the clone would be wrong, and hide the line above.
	if (oldGit === null && (await clone.exists())) await clone.mustBeTheRepository();

	if (!repository.mayWrite)
		warnings.push({
			text: `@${repository.viewer} may only read ${repository.name}, so the factory can't push or merge there.`,
			url: repository.url,
		});
	const noLabel = await whyNoLabel(run, repository, settings.label);
	if (noLabel !== null)
		warnings.push({
			text: `${repository.name} has no label “${settings.label}”, and the factory can't make it: ${noLabel} An issue is handed to the factory with it.`,
			url: `${repository.url}/labels`,
		});
	if (!(await knowsGitleaks(run)))
		warnings.push({
			text: "gitleaks 8.19 or newer isn't on this machine. Without it only the best-known secrets are found before a push.",
			url: "https://github.com/gitleaks/gitleaks#installing",
		});
	if (showsOnGitHub(settings, repository) && !(await canUploadFiles(run)))
		warnings.push({
			text: "gh on this machine is too old to put the pictures of a review on its pull request. Everything else works.",
			url: "https://github.com/cli/cli#installation",
		});
	warnings.push(...(await whatTheMarksMean(run, repository)));
	if ((await protectionOf(run, repository)) === "missing")
		warnings.push({
			text: `The branch ${repository.defaultBranch} of ${repository.name} is not protected on GitHub: anybody who may write can push to it without a review.`,
			url: `${repository.url}/settings/branches`,
		});
	return { isPublic: repository.isPublic, warnings, machine: await agentsUserWarning(run, pi) };
}

/** A line that is mistyped would be a silence. */
async function whatTheMarksMean(run: RunProgram, repository: Repository): Promise<readonly Warn[]> {
	const { patterns, asked, trouble } = await readMarks(run, repository);
	const url = `${repository.url}/blob/${repository.newest.head}/${LOOK_TWICE}`;
	const said = `${LOOK_TWICE} in ${repository.name}`;
	const until = "Until then a second agent looks at every change, and you are asked before every merge.";
	if (trouble !== null) return [{ text: `${said} can't be used: ${trouble}. ${until}`, url }];
	const lines = [...new Set([...patterns, ...asked])];
	if (lines.length === 0) return [];
	const names = await readFileNames(run, repository);
	const mistyped = names === null ? [] : reachingNothing(lines, names);
	const texts = mistyped.map((line) => `${said} names “${line}”, and there is no such file or folder now.`);
	if (asked.includes("")) texts.push(`${said} has a line “ask” with no file behind it, so it asks about nothing.`);
	return texts.map((text) => ({ text, url }));
}

/** Makes the label where it is missing. `null`: it is there. */
async function whyNoLabel(run: RunProgram, repository: Repository, label: string): Promise<string | null> {
	if (await knowsLabel(run, repository, label)) return null;
	if (!repository.mayWrite) return `@${repository.viewer} may only read there.`;
	try {
		await makeLabel(run, repository, label);
		return null;
	} catch (error) {
		if (!(error instanceof Trouble) || error.retry) throw error;
		// Somebody else may have made it a moment ago.
		if (await knowsLabel(run, repository, label)) return null;
		return error.message.replace(/\.?$/, ".");
	}
}
