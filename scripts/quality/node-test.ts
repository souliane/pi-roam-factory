// What `node` gets to run test files as a plugin's `npm test` and `npm run test:page` run theirs.

/** Which of Pi Roam's set-ups a test file wants; `null`: none, as those of `scripts`. */
export type Kind = "register" | "page" | null;

export function testArgs(kind: Kind, options: readonly string[], files: readonly string[]): readonly string[] {
	return [
		"--disable-warning=ExperimentalWarning",
		...(kind === null ? [] : [`--import=@earendil-works/pi-roam/v1/testing/${kind}`]),
		...options,
		"--test",
		"--test-timeout=120000",
		...files,
	];
}
