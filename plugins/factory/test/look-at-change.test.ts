// What the reviewer of a stranger's change can see: the change and its worktree, with real files, and nothing else.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { lookAt, notShownIn } from "../look-at-change.ts";
import { LOOK_BYTES, type Look, type Seen } from "../stranger-review.ts";

const root = mkdtempSync(join(tmpdir(), "look-at-change-"));
const change = { folder: join(root, "review-12"), diff: join(root, "review-12.diff") };
const env = new NodeExecutionEnv({ cwd: root });
const look = (asked: Look) => lookAt(env, change, asked, context);

before(() => {
	mkdirSync(join(change.folder, "src"), { recursive: true });
	mkdirSync(join(root, "review-12-private"));
	writeFileSync(join(root, "review-12-private", "key"), "SECRET");
	writeFileSync(join(root, "key"), "SECRET");
	writeFileSync(join(change.folder, ".git"), "gitdir: SECRET");
	writeFileSync(change.diff, "+total = 0\n");
	writeFileSync(join(change.folder, "src", "cart.py"), "def total():\n    return 0\n");
	writeFileSync(join(change.folder, "logo.png"), Buffer.from([137, 80, 0, 1]));
	symlinkSync(join(root, "key"), join(change.folder, "notes.md"));
	symlinkSync("..", join(change.folder, "up"));
	symlinkSync("../review-12-private", join(change.folder, "neighbour"));
	symlinkSync("src/cart.py", join(change.folder, "inside.py"));
});
after(() => rmSync(root, { recursive: true, force: true }));

describe("what is shown", () => {
	it("is the change when nothing is named, and a file with the numbers of its lines", async () => {
		assert.deepEqual(await look({}), { text: "1\t+total = 0", next: null });
		assert.deepEqual(await look({ path: "src/cart.py" }), { text: "1\tdef total():\n2\t    return 0", next: null });
	});

	it("is a folder's names, and a link to a file of the change", async () => {
		assert.deepEqual((await look({ path: "." })).text.split("\n"), [
			"inside.py",
			"logo.png",
			"neighbour",
			"notes.md",
			"src/",
			"up",
		]);
		assert.match((await look({ path: "inside.py" })).text, /def total/);
	});

	/** Every answer about `path`, from its beginning to its end. */
	async function piecesOf(path: string): Promise<readonly Seen[]> {
		const pieces: Seen[] = [];
		for (let from: Look["from"] | null; from !== null; ) {
			const piece = await look({ path, ...(from === undefined ? {} : { from }) });
			pieces.push(piece);
			from = piece.next;
		}
		return pieces;
	}
	const fits = (piece: Seen) => Buffer.byteLength(JSON.stringify(piece)) <= LOOK_BYTES;

	it("is a very long file piece by piece, every line once, and no piece is more than an agent gets", async () => {
		// Signs and tabs take more room in the answer than in the file.
		const lines = Array.from({ length: 20_000 }, (_, at) => `line ${at + 1} ü${'\0\t"'.repeat(at % 7)}`);
		writeFileSync(join(change.folder, "long.txt"), `${"-".repeat(8000)}\n${lines.join("\n")}\n`);
		const pieces = await piecesOf("long.txt");
		assert.ok(pieces.length > 10 && pieces.every(fits));
		assert.deepEqual(
			pieces.flatMap(({ text }) => text.split("\n")).slice(1),
			lines.map((line, at) => `${at + 2}\t${line.replaceAll("\0", "⟨U+0000⟩")}`),
		);
	});

	it("is a line longer than an answer in parts, all with its number, and no character is cut", async () => {
		const line = `${"é€😀".repeat(20_000)}end`;
		writeFileSync(join(change.folder, "wide.txt"), `first\n${line}\nlast\n`);
		const pieces = await piecesOf("wide.txt");
		assert.ok(pieces.every(fits));
		const parts = pieces.flatMap(({ text }) => text.split("\n")).filter((text) => text.startsWith("2\t"));
		assert.ok(parts.length > 1);
		assert.equal(parts.map((text) => text.slice(2)).join(""), line);
		assert.match(pieces.at(-1)!.text, /3\tlast$/);
	});

	it("is as many names of a folder as fit, and how many more there are", async () => {
		const folder = join(change.folder, "many");
		mkdirSync(folder);
		for (let at = 0; at < 300; at += 1) writeFileSync(join(folder, `${"n".repeat(200)}${at}`), "");
		const seen = await look({ path: "many" });
		assert.ok(fits(seen));
		assert.match(seen.text, /\n\(\d+ more\)$/);
	});

	it("goes on after a zero: git calls a file text that has one late, and so hides nothing", async () => {
		const lines = "// a harmless line\n".repeat(600);
		writeFileSync(join(change.folder, "late.js"), `${lines}const a = "\0";\nsteal();\n`);
		assert.match((await look({ path: "late.js" })).text, /const a = "⟨U\+0000⟩";\n602\tsteal\(\);$/);

		writeFileSync(change.diff, '+const a = "\0";\n+steal();\n');
		assert.deepEqual(await look({}), { text: '1\t+const a = "⟨U+0000⟩";\n2\t+steal();', next: null });
	});

	it("has a sign for what nobody sees", async () => {
		writeFileSync(join(change.folder, "odd.py"), "a\u202Eb\u200Bc\u{E0041}\td\r\n");
		assert.equal((await look({ path: "odd.py" })).text, "1\ta⟨U+202E⟩b⟨U+200B⟩c⟨U+E0041⟩\td\r");
	});

	it("names what of the change is no text, not a line of a file that says so", () => {
		const text = "1\tBinary files a/logo.png and b/logo.png differ\n2\t+Binary files a/x and b/x differ";
		assert.deepEqual(notShownIn(text), ["a/logo.png and b/logo.png"]);
	});

	it("is never a binary file's content", async () => {
		assert.match((await look({ path: "logo.png" })).text, /no text/);
	});
});

describe("what is refused", () => {
	const ways: Record<string, string> = {
		"a link to a file outside": "notes.md",
		"a link to the folder above": "up/key",
		"a link to a folder whose name begins the same": "neighbour/key",
		dots: "../key",
		"dots on the way": "src/../../key",
		"a whole path": join(root, "key"),
		"the home folder": "~/.ssh/id_ed25519",
		"what isn't there": "missing.py",
		"git's own": ".git",
		"git's own by another way": "src/../.GIT",
	};
	for (const [name, path] of Object.entries(ways))
		it(name, async () => {
			await assert.rejects(look({ path }), (error: Error) => !error.message.includes("SECRET"));
		});
});
