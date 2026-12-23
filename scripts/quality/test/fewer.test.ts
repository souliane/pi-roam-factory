// Settings don't get more unasked.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { moreSettings, settingsIn } from "../fewer.ts";
import { pluginFolders, ROOT } from "../repository.ts";

const BEFORE = { page: ["Model", "Label"], file: ["model"] };

it("reads the list by its parts", () =>
	assert.deepEqual(settingsIn("page | Model\npage | Steps > Coding | twice\nfile | model\n"), {
		page: ["Model", "Steps > Coding | twice"],
		file: ["model"],
	}));

it("lets settings go, and one take the place of another", () => {
	assert.deepEqual(moreSettings(BEFORE, { page: ["Model"], file: ["model"] }, ""), []);
	assert.deepEqual(moreSettings(BEFORE, { page: ["Model", "Merging"], file: ["model"] }, ""), []);
	assert.deepEqual(moreSettings(null, BEFORE, ""), []);
	assert.deepEqual(moreSettings(BEFORE, null, ""), []);
});

it("asks about one more, on a page and in a file, and about the first of a new page", () => {
	const after = { page: ["Model", "Label", "Colour"], file: ["model", "colour"], phone: ["Topic"] };
	assert.deepEqual(
		moreSettings(BEFORE, after, "feat: colours").map((sentence) => sentence.replace(/ Can the code.*message:/, "")),
		[
			"A setting more in page (3, 2 before). Setting: Colour: <why>",
			"A setting more in file (2, 1 before). Setting: colour: <why>",
			"A setting more in phone (1, 0 before). Setting: Topic: <why>",
		],
	);
});

it("takes a reason for the very setting, not a word", () => {
	const after = { ...BEFORE, page: ["Model", "Label", "Steps > Colour"] };
	const judged = (line: string) => moreSettings(BEFORE, after, `feat: colours\n\n${line}\n`).length;
	assert.equal(judged("Setting: Steps > Colour: nobody else knows it; Size went"), 0);
	assert.equal(judged("Setting: Steps > Colour: because"), 1);
	assert.equal(judged("Setting: Colour: nobody else knows it; Size went"), 1);
});

it("asks for as many reasons as there are more, not for one that was only named anew", () => {
	const after = { ...BEFORE, page: ["Model", "Mark", "Colour"] };
	assert.equal(moreSettings(BEFORE, after, "feat: a").length, 2);
	assert.deepEqual(moreSettings(BEFORE, after, "feat: a\n\nSetting: Colour: nobody else knows it"), []);
});

it("counts every plugin that draws settings, and no other", async () => {
	const read = (file: string) => (existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), "utf8") : "");
	const listed = Object.keys(settingsIn(read("scripts/quality/settings.txt"))).map((part) => part.split(":")[0]);
	const draws = /\bsettings: \{|\bpreference(View|Section)\b/;
	const drawing = (await pluginFolders()).filter((folder) => draws.test(read(`${folder}/web.tsx`)));
	assert.ok(drawing.length > 0, "none is found any more: do they draw them in another way?");
	assert.deepEqual(
		[...new Set(listed)].toSorted((a = "", b = "") => a.localeCompare(b)),
		drawing.map((folder) => folder.replace("plugins/", "")).toSorted((a = "", b = "") => a.localeCompare(b)),
	);
});
