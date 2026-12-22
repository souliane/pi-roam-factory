// A repository's name as a person types or pastes it.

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
