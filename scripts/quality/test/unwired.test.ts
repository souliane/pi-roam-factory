// A text nobody says and a script nobody starts are found, and what is used in any way isn't.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { unwired } from "../unwired.ts";

const TEXTS = `const COLOURS = {
	red: "red",
};
const base = {
	hello: "Hello",
	gone: "Bye",
	inside: "a",
	both: () => base.inside + COLOURS[colour],
	stateOpen: "open",
	// said by: a plugin that isn't here
	elsewhere: "b",
};
`;

it("finds a text and a script that nothing uses, and no other", () => {
	const files = {
		"plugins/shop/texts.ts": TEXTS,
		// biome-ignore lint/suspicious/noTemplateCurlyInString: a page as it is written
		"plugins/shop/page.tsx": '<p title={t(`state${now}`)}>{t("hello")}{t("both")}</p>;\n',
		"scripts/pack.ts": "",
		"scripts/told.sh": "",
		"scripts/forgotten.ts": "",
		"docs/install.md": "Run `scripts/told.sh` once.",
		"package.json": '{ "scripts": { "pack": "node scripts/pack.ts" } }',
	};
	assert.deepEqual(unwired(new Map(Object.entries(files))), [
		"plugins/shop/texts.ts: no page and no card says the text gone. Take it out, or say above it: // said by: <what>",
		"scripts/forgotten.ts: nothing starts this script.",
	]);
});

it("finds nothing of the kind here", () => {
	const program = fileURLToPath(new URL("../unwired.ts", import.meta.url));
	const { status, stderr } = spawnSync("node", [program], { encoding: "utf8" });
	assert.deepEqual([status, stderr], [0, "Found 0 errors.\n"]);
});
