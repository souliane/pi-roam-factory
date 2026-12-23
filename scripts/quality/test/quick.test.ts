// The quick run takes what a change touches, and hides nothing it left out.
import assert from "node:assert/strict";
import { it } from "node:test";
import { chosen, inWords } from "../quick-choice.ts";

const TESTS = [
	{ name: "plugins/factory/test/engine/flow.test.ts", text: "" },
	{ name: "plugins/factory/test/rows.test.ts", text: 'import { row } from "../rows.ts";' },
	{ name: "plugins/factory/test/board.test.tsx", text: 'import type { Row } from "../rows.ts";' },
	{ name: "plugins/factory/test/when.test.ts", text: 'import { when } from "../../shared/when.ts";' },
	{ name: "plugins/inbox/test/card.test.tsx", text: 'import { Card } from "../card.tsx";' },
	{ name: "plugins/loops/test/run.test.ts", text: 'import { run } from "../run.ts";' },
];

it("runs the engine's tests, those that name a changed file, and changed ones", () => {
	const changed = [
		"docs/work.md",
		"scripts/quality/commit.ts",
		"plugins/factory/engine/flow.ts",
		"plugins/factory/rows.ts",
		"plugins/factory/store.ts",
		"plugins/factory/look.module.css",
		"plugins/factory/instructions/code.md",
		"plugins/shared/when.ts",
		"plugins/inbox/test/card.test.tsx",
	];
	const choice = chosen(changed, TESTS);
	const left = ["plugins/loops/test/run.test.ts"];
	const untried = [
		"plugins/factory/store.ts",
		"plugins/factory/look.module.css",
		"plugins/factory/instructions/code.md",
		"plugins/shared/when.ts",
	];
	assert.deepEqual(choice, {
		run: TESTS.map(({ name }) => name).filter((name) => !left.includes(name)),
		left,
		untried,
	});
	assert.equal(
		inWords(choice),
		[
			"**Not all tests:** 5 test files ran, 1 did not. The whole run comes once per version.",
			"",
			"Changed, and tried here not at all or only in part:",
			...untried.map((file) => `- ${file}`),
			"",
			"<details><summary>Not run</summary>",
			"",
			"- plugins/loops/test/run.test.ts",
			"",
			"</details>",
			"",
		].join("\n"),
	);
});

it("says that it isn't all, also when every changed file has its test", () =>
	assert.match(
		inWords(chosen(["plugins/loops/run.ts"], TESTS)),
		/^\*\*Not all tests:\*\* 2 test files ran, 4 did not/,
	));
