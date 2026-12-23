// The archive of a factory's files: made here and read here, read by a program of others and made by it, and what is
// none.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { unzipped, zipped } from "../zip.ts";

const FILES = [
	{ path: "factory.json", text: '{ "a": "ü" }\n' },
	{ path: "loops/coding.md", text: "Build.\n".repeat(200) },
	{ path: "loops/empty.md", text: "" },
];

/** What Python's own archives do: another program than ours, there wherever the tests run. */
const PYTHON = `
import sys, zipfile
way, path = sys.argv[1:]
if way == "read":
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        for name in z.namelist(): sys.stdout.write(name + "\\n" + z.read(name).decode())
else:
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.mkdir("loops")
        z.writestr("factory.json", '{ "a": "ü" }\\n')
        z.writestr("loops/coding.md", "Build.\\n" * 200)
        z.writestr("loops/empty.md", "")
`;

describe("an archive", () => {
	let folder: string;
	before(async () => {
		folder = await mkdtemp(join(tmpdir(), "zip-"));
	});
	after(() => rm(folder, { recursive: true }));
	const python = (way: "read" | "write", path: string) =>
		execFileSync("python3", ["-c", PYTHON, way, path], { encoding: "utf8" });

	it("made here is read here", async () => {
		assert.deepEqual(await unzipped(zipped(FILES)), FILES);
	});

	it("made here is one for others", async () => {
		const path = join(folder, "ours.zip");
		await writeFile(path, zipped(FILES));
		assert.equal(python("read", path), FILES.map((file) => `${file.path}\n${file.text}`).join(""));
	});

	it("packed by others is read, without its folders", async () => {
		const path = join(folder, "theirs.zip");
		python("write", path);
		assert.deepEqual(await unzipped(new Uint8Array(await readFile(path))), FILES);
	});

	it("that is none, is cut off or is damaged is refused", async () => {
		const whole = zipped(FILES);
		assert.equal(await unzipped(new Uint8Array()), undefined);
		assert.equal(await unzipped(new TextEncoder().encode("no archive at all, only words")), undefined);
		assert.equal(await unzipped(whole.slice(0, whole.length - 30)), undefined);
		assert.equal(await unzipped(whole.slice(40)), undefined);
	});
});
