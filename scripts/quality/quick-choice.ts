// Which tests the quick run takes for a change, and what it says about the others: the engine's, which take a minute, and
// each test file that names a changed file itself.

import { namedIn } from "./imports.ts";

const ENGINE = "plugins/factory/test/engine/";

export type TestFile = { readonly name: string; readonly text: string };

export type Choice = {
	readonly run: readonly string[];
	readonly left: readonly string[];
	/** Changed files of the product that no test names, or that reach further than the tests that do. */
	readonly untried: readonly string[];
};

export function chosen(changed: readonly string[], tests: readonly TestFile[]): Choice {
	const names = new Map(tests.map(({ name, text }) => [name, namedIn(name, text)]));
	const isRun = (name: string) =>
		name.startsWith(ENGINE) || changed.includes(name) || names.get(name)?.some((file) => changed.includes(file));
	const [run, left] = [tests.filter(({ name }) => isRun(name)), tests.filter(({ name }) => !isRun(name))];
	const isTriedByOthers = (file: string) =>
		!file.startsWith("plugins/") || /\/test\/|^plugins\/factory\/engine\/.+\.ts$/.test(file);
	// What several plugins share, a style and a text an agent gets are never tried by the few tests that name them.
	const isWide = (file: string) => file.startsWith("plugins/shared/") || !/\.tsx?$/.test(file);
	const isNamed = (file: string) => [...names.values()].some((files) => files.includes(file));
	return {
		run: run.map(({ name }) => name),
		left: left.map(({ name }) => name),
		untried: changed.filter((file) => !isTriedByOthers(file) && (isWide(file) || !isNamed(file))),
	};
}

export function inWords({ run, left, untried }: Choice): string {
	const list = (files: readonly string[]) => files.map((file) => `- ${file}`).join("\n");
	return [
		`**Not all tests:** ${run.length} test files ran, ${left.length} did not. The whole run comes once per version.`,
		...(untried.length > 0 ? [`\nChanged, and tried here not at all or only in part:\n${list(untried)}`] : []),
		`\n<details><summary>Not run</summary>\n\n${list(left)}\n\n</details>\n`,
	].join("\n");
}
