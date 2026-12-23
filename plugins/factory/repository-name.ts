// A repository's name as a person types or pastes it, and what they may set for it.

import { bool, opt, str } from "@earendil-works/pi-roam/v1";

/** `owner/name` on GitHub. */
export const RepositoryName = str({ min: 3, max: 140, pattern: "^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$" });

/** What a person may change about a repository; what is left out stays. */
export const REPOSITORY_CHANGE = {
	picturesOnGitHub: opt(bool()),
};

const NAME = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/** `owner/name` from what was typed: the name itself or the address of a page of the repository; else `undefined`. */
export function repositoryName(typed: string): string | undefined {
	const name = typed
		.trim()
		.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
		.split("/")
		.slice(0, 2)
		.join("/")
		.replace(/\.git$/, "");
	return NAME.test(name) && name.length <= 140 ? name : undefined;
}
