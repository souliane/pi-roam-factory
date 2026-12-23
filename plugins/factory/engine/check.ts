// Is everything there that the factory needs for this repository? What it may make itself, the label, it makes.

import { agentsUserWarning } from "./agents-user.ts";
import { canUploadFiles, knowsGitleaks, whyGitIsTooOld } from "./gh.ts";
import { knowsLabel, makeLabel, protectionOf, readRepository } from "./github.ts";
import { showsOnGitHub } from "./pictures.ts";
import type { RunProgram } from "./run.ts";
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
	const clone = new Clone(run, repository, folder, settings.privateWords);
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
	return {
		isPublic: repository.isPublic,
		warnings: [...warnings, ...(await protectionWarnings(run, repository))],
		machine: await agentsUserWarning(run, pi),
	};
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

export async function protectionWarnings(run: RunProgram, repository: Repository): Promise<readonly Warn[]> {
	if ((await protectionOf(run, repository)) !== "missing") return [];
	const text =
		`The branch ${repository.defaultBranch} of ${repository.name} is not protected on GitHub: ` +
		"anybody who may write can push to it without a review.";
	return [{ text, url: `${repository.url}/settings/branches` }];
}
