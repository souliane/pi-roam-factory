// What a change brings of other people's packages: found without an agent, and always a person's to say yes to.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { whatIsWeakened } from "../../engine/weakened.ts";
import { changed as file } from "./samples.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const unread = (name: string) => [`\`${name}\` changes. Its packages aren't read.`];
const gets = (name: string, what: string) => [`\`${name}\` adds ${what}.`];
const brings = (name: string, what: string) => [`\`${name}\` brings ${what}.`];
const RISK = ", which can lead to another registry or let packages run programs.";
const key = (name: string) => `    "node_modules/${name}": {`;
const patch = (...lines: readonly string[]) => `@@ -1,9 +1,9 @@\n${lines.join("\n")}`;
const added = (...lines: readonly string[]) => patch(...lines.map((line) => `+${line}`));
const numbered = (count: number) => Array.from({ length: count }, (_, at) => `p${at + 1}`);
const quoted = (count: number) =>
	numbered(count)
		.map((each) => `\`${each}\``)
		.join(", ");

describe("what a change brings of other people's packages", () => {
	for (const [what, change, found] of [
		[
			"the new names of package-lock.json",
			file("package-lock.json", added(key("left-pad"), '      "version": "1.3.0"', "    },", key("is-odd"))),
			brings("package-lock.json", "`left-pad` and `is-odd`"),
		],
		[
			"a new name inside another package, once",
			file(
				"web/npm-shrinkwrap.json",
				added(key("cart/node_modules/@acme/money"), key("till/node_modules/@acme/money")),
			),
			brings("web/npm-shrinkwrap.json", "`@acme/money`"),
		],
		[
			"nothing for a name that only moved",
			file("package-lock.json", patch(`-${key("cart/node_modules/left-pad")}`, `+${key("left-pad")}`)),
			[],
		],
		[
			"nothing for a newer version alone",
			file(
				"package-lock.json",
				patch(` ${key("left-pad")}`, '-      "version": "1.0.0"', '+      "version": "1.0.1"'),
			),
			[],
		],
		["nothing for lines taken out alone", file("package-lock.json", patch(`-${key("left-pad")}`)), []],
		[
			"package-lock.json without its lines",
			file("package-lock.json", null, { changes: 4000 }),
			unread("package-lock.json"),
		],
		[
			"the new name of uv.lock, and not what it needs",
			file("uv.lock", added('name = "httpx"', 'version = "1.0"', "dependencies = [", '    { name = "anyio" },')),
			brings("uv.lock", "`httpx`"),
		],
		["nothing for a newer version in uv.lock", file("uv.lock", patch(' name = "httpx"', '+version = "2"')), []],
		[
			"the new name of poetry.lock",
			file("api/poetry.lock", added('name = "httpx"')),
			brings("api/poetry.lock", "`httpx`"),
		],
		[
			"the new name of a script's lock file",
			file("tool.py.lock", added('name = "rich"')),
			brings("tool.py.lock", "`rich`"),
		],
		["Cargo.lock, which isn't read", file("Cargo.lock", added('name = "serde"')), unread("Cargo.lock")],
		["yarn.lock that is deleted", file("yarn.lock", patch("-a"), { status: "removed" }), unread("yarn.lock")],
		[
			"a line of requirements.txt",
			file("requirements.txt", added("# the client", "", "httpx>=1")),
			gets("requirements.txt", "`httpx>=1`"),
		],
		[
			"a line of requirements/base.txt",
			file("requirements/base.txt", added("--index-url https://pypi.acme.shop")),
			gets("requirements/base.txt", "`--index-url https://pypi.acme.shop`"),
		],
		["nothing for a comment in requirements.in", file("requirements.in", added("  # via httpx", "  ")), []],
		["nothing for a line taken out of requirements.txt", file("requirements.txt", patch("-httpx")), []],
		[
			"five lines of a list",
			file("requirements-dev.in", added(...numbered(5))),
			gets("requirements-dev.in", "`p1`, `p2`, `p3`, `p4` and `p5`"),
		],
		[
			"the first five of six lines, and that there is one more",
			file("requirements-dev.in", added(...numbered(6))),
			gets("requirements-dev.in", `${quoted(5)} and 1 more`),
		],
		[
			"twenty names",
			file("package-lock.json", added(...numbered(20).map(key))),
			brings("package-lock.json", `${quoted(19)} and \`p20\``),
		],
		[
			"the first twenty of 21 names",
			file("package-lock.json", added(...numbered(21).map(key))),
			brings("package-lock.json", `${quoted(20)} and 1 more`),
		],
		["a new .npmrc", file(".npmrc", added("a"), { status: "added" }), [`It adds .npmrc${RISK}`]],
		["a changed .npmrc", file("web/.npmrc", added("a")), [`It changes web/.npmrc${RISK}`]],
		[
			".npmrc that moves away",
			file("npmrc.old", null, { status: "renamed", previousName: ".npmrc", changes: 0 }),
			["It moves .npmrc to npmrc.old."],
		],
		...[".yarnrc.yml", "pnpm-workspace.yaml", "pip.conf", "uv.toml", ".gitmodules"].map(
			(name) => [`a changed ${name}`, file(name, added("a")), [`It changes ${name}${RISK}`]] as const,
		),
	] as const)
		it(`is ${what}`, () => {
			assert.deepEqual(whatIsWeakened([change], false), found);
		});

	it("isn't said of an update by Dependabot, for which a person said yes", () => {
		const files = [
			file("package-lock.json", added(key("left-pad"))),
			file("Cargo.lock", added("a")),
			file("requirements.txt", added("httpx")),
		];
		assert.deepEqual(whatIsWeakened(files, true), []);
	});
});

describe("a change that brings a package", () => {
	const LOCK = { filename: "package-lock.json", status: "modified", patch: added(key("left-pad")) };
	const FEWER = { filename: "test/cart.test.js", status: "modified", patch: patch("-it('a', () => {});") };
	const reason = (id: number) => ({ id, reason: `Reason ${id}.` });

	it("keeps every sentence on the card: long reasons get the room that is left, on one line each", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		shop.files.set(12, [FEWER, { ...FEWER, filename: "test/till.test.js" }, LOCK]);
		await shop.tick("review");

		const long = `It is needed.\n\n- ${"So it is. ".repeat(190)}`;
		const weakened = [{ id: 1, reason: "Short." }, ...[2, 3].map((id) => ({ id, reason: long }))];
		await shop.finish("review", 12, { ...PASS, weakened });
		await shop.tick("review");
		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask" && ask.card === "merge", JSON.stringify(ask));
		assert.ok(ask.text.length > 3900 && ask.text.length <= 4000, `${ask.text.length}`);
		const [first, second, third, ...rest] = ask.text.split("for each:\n")[1]?.split("\n") ?? [];
		assert.equal(first, "- test/cart.test.js has 1 fewer test. The review: Short.");
		assert.match(second ?? "", /^- test\/till\.test\.js has 1 fewer test\. The review: It is needed\. - So .*…$/);
		assert.match(third ?? "", /^- `package-lock\.json` brings `left-pad`\. The review: It is needed\. - So .*…$/);
		assert.deepEqual(rest, []);
	});

	for (const [what, files, said] of [
		["alone", [LOCK], ["`package-lock.json` brings `left-pad`. The review: Reason 1."]],
		[
			"beside a test that goes",
			[LOCK, FEWER],
			[
				"`package-lock.json` brings `left-pad`. The review: Reason 1.",
				"test/cart.test.js has 1 fewer test. The review: Reason 2.",
			],
		],
	] as const)
		it(`is asked about also with “By itself”, ${what}: the card says why, and no second agent is started`, async (t) => {
			const shop = new Shop(t);
			shop.settings = { ...shop.settings, merge: "by-itself" };
			const pull = shop.addPull();
			shop.files.set(12, [...files]);
			await shop.tick("review");

			await shop.finish("review", 12, { ...PASS, weakened: files.map((_, at) => reason(at + 1)) });
			assert.deepEqual(kinds(await shop.tick("review")), []);
			const [ask] = (await shop.tick("ship")).actions;

			assert.ok(ask?.type === "ask" && ask.card === "merge", JSON.stringify(ask));
			assert.match(ask.text, /It touches its own checks or packages\./);
			assert.ok(ask.text.endsWith(`:\n${said.map((each) => `- ${each}`).join("\n")}`), ask.text);
			// GitHub's review names each sentence once, with its reason behind it.
			assert.match(String(shop.writes[0]?.body), /brings `left-pad`\. Reason: Reason 1\./);
			assert.equal(pull.ended, null);
		});
});
