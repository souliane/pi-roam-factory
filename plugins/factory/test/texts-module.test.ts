// The code of a text in a generated module: the text letter for letter, and line for line what git compares.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { moduleOf } from "../../shared/test/module-of.ts";
import { textCode } from "../../shared/texts-module.ts";

const moduleWith = (text: string) => `export const TEXT = ${textCode(text)};\n`;

/** The module git makes of two changes of `base`. It throws where they clash. */
async function merged(t: TestContext, base: string, one: string, other: string): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "texts-"));
	t.after(() => rm(folder, { recursive: true }));
	for (const [name, text] of Object.entries({ base, one, other }))
		await writeFile(join(folder, name), moduleWith(text));
	return execFileSync("git", ["merge-file", "-p", "one", "base", "other"], { cwd: folder, encoding: "utf8" });
}

it("gives back the text, letter for letter", async () => {
	const texts = ["", "one", "one\n", "\n\n", `"it's" \`so\`\n`, "a written \\n, a tab\t\r\nand a break\u2028"];
	for (const text of texts) assert.equal((await moduleOf(moduleWith(text))).TEXT, text);
});

it("lets git join a change of the first paragraph with one of the last", async (t) => {
	const base = "# Title\n\nFirst.\n\n## More\n\nLast.\n";
	const one = base.replace("First.", "First, and more.");
	const other = base.replace("Last.", "Last, and more.");
	const both = one.replace("Last.", "Last, and more.");
	assert.equal((await moduleOf(await merged(t, base, one, other))).TEXT, both);
});

// Else a bundle keeps every text of the module, also where it takes one alone.
it("is marked so that a bundle may leave it out", () => {
	assert.ok(textCode("one\ntwo").startsWith("/* @__PURE__ */ ["));
});

it("clashes where two changes are of the same line", async (t) => {
	await assert.rejects(merged(t, "a\nb\n", "a\nc\n", "a\nd\n"), { status: 1 });
});
