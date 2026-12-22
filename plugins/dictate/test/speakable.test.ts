// An answer's Markdown as sentences to say: what is said, what isn't, and that a text arriving in any chunks says the
// same as the whole one, each sentence once and none before it is certain.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PIECE_MAX, Speakable } from "../speakable.ts";

const whole = (markdown: string, language?: string) => new Speakable(language).next(markdown, true);

/** What is handed out when `markdown` arrives `size` characters at a time. */
function streamed(markdown: string, size: number, language?: string): string[] {
	const speakable = new Speakable(language);
	const said: string[] = [];
	for (let at = size; at < markdown.length; at += size) said.push(...speakable.next(markdown.slice(0, at)));
	return [...said, ...speakable.next(markdown, true)];
}

const CASES: readonly {
	readonly name: string;
	readonly markdown: string;
	readonly said: readonly string[];
	readonly language?: string;
}[] = [
	{
		name: "plain sentences, with emphasis and line breaks inside them",
		markdown: "It **works. It is** _really_\nfast! Is it ***done***? Yes",
		said: ["It works.", "It is really fast!", "Is it done?", "Yes"],
	},
	{
		name: "headings, lists, nested lists, tasks and quotes",
		markdown:
			"# What changed\n\n- One thing. And more\n- Two\n  - Below two\n\n1. First do this\n2. Then that\n\n- [x] Tested\n\n> Quoted words.\n",
		said: [
			"What changed",
			"One thing.",
			"And more",
			"Two",
			"Below two",
			"1. First do this",
			"2. Then that",
			"Tested",
			"Quoted words.",
		],
	},
	{
		name: "no code blocks, tables, rules, pictures or tags",
		markdown:
			"Before.\n\n```ts\nconst a = 1. B;\n```\n\n    indented. Code\n\n| A. B | C |\n|---|---|\n| One. Two | 3 |\n\n---\n\n![A picture](x.png)\n\n<details>\n<summary>More. Here</summary>\n</details>\n\nAfter <b>all</b>. ~~Not. This~~ Bye.",
		said: ["Before.", "After all.", "Bye."],
	},
	{
		name: "a link's words, an address as its site, a path as its last piece",
		markdown:
			"See [the guide. Part two](https://example.com/a/b?c=1). Or https://www.example.org/very/long?x=1. Look at src/app/main.ts:12, /etc/hosts and ~/notes/. Then and/or he/she/they.",
		said: [
			"See the guide.",
			"Part two.",
			"Or example.org.",
			"Look at main.ts, hosts and notes.",
			"Then and/or he/she/they.",
		],
	},
	{
		name: "names and short commands in code, not code proper",
		markdown:
			"Run `npm test` and `git push --force`, call `read_file()` in `roam/dictate/bridge.ts`. Set `const a = { b: 1 };` too. Open `https://example.com/x`.",
		said: ["Run npm test and git push --force, call read file in bridge.ts.", "Set too.", "Open example.com."],
	},
	{
		name: "abbreviations, initials and numbers don't end a sentence",
		markdown:
			"Dr. Smith and J. R. Miller came, e.g. on Monday, i.e. Today. It costs 1,234.56 or 3.14 etc. and v1.2.3 is out. In 2026. Then no. 5 won.",
		said: [
			"Dr. Smith and J. R. Miller came, e.g. on Monday, i.e. Today.",
			"It costs 1,234.56 or 3.14 etc. and v1.2.3 is out.",
			"In 2026.",
			"Then no. 5 won.",
		],
	},
	{
		name: "German",
		language: "de",
		markdown: "Am 21. Dezember ist z. B. Montag. Dr. Müller kommt bzw. Frau Weiß. Geht's? Ja!",
		said: ["Am 21. Dezember ist z. B. Montag.", "Dr. Müller kommt bzw. Frau Weiß.", "Geht's?", "Ja!"],
	},
	{
		name: "French, with its spaces before marks",
		language: "fr",
		markdown: "Ça marche ! Vraiment ? « Oui. » M. Dupont l'a vu, p. ex. Hier : c'est fini.",
		said: ["Ça marche!", "Vraiment?", "« Oui.»", "M. Dupont l'a vu, p. ex. Hier: c'est fini."],
	},
	{
		name: "Chinese, Japanese, Hindi and Greek",
		language: "el",
		markdown: "你好。今天很好！明天呢？\n\nこんにちは。元気ですか。\n\nनमस्ते। आप कैसे हैं?\n\nΤι κάνεις; Καλά.",
		said: [
			"你好。",
			"今天很好！",
			"明天呢？",
			"こんにちは。",
			"元気ですか。",
			"नमस्ते।",
			"आप कैसे हैं?",
			"Τι κάνεις;",
			"Καλά.",
		],
	},
	{
		name: "no emoji, arrows, footnotes, entities, commits or ids",
		markdown:
			"Done ✅. 🎉 Next: a → b &amp; more[^1]. Commit `eca7a801c` (eca7a801c) is in, 01a2997d-f4e6-76e9-bcd1-d7908ac43381 too.",
		said: ["Done.", "Next: a, b & more.", "Commit is in, too."],
	},
	{
		name: "nothing at all",
		markdown: "```sh\nls\n```\n\n---\n\n🎉 ...",
		said: [],
	},
];

describe("what is said", () => {
	for (const { name, markdown, said, language } of CASES) {
		it(name, () => assert.deepEqual(whole(markdown, language), said));
		it(`${name}: in chunks of any size`, () => {
			for (const size of [1, 2, 3, 7, 20]) assert.deepEqual(streamed(markdown, size, language), said, `by ${size}`);
		});
	}

	it("cuts an endless sentence at commas, else at spaces, and loses nothing", () => {
		const commas = `${Array.from({ length: 60 }, (_, i) => `thing number ${i}`).join(", ")}.`;
		const spaces = "word ".repeat(200).trim();
		for (const text of [commas, spaces, "x".repeat(700)]) {
			const pieces = whole(text);
			assert.ok(pieces.length > 1 && pieces.every(({ length }) => length <= PIECE_MAX));
			assert.equal(pieces.join("").replaceAll(" ", ""), text.replaceAll(" ", ""));
		}
	});
});

describe("while it is written", () => {
	it("hands a sentence out once the next one begins, split over chunks as it may be", () => {
		const speakable = new Speakable();
		const steps: [string, string[]][] = [
			["The bui", []],
			["The build is gr", []],
			["The build is green. ", []],
			["The build is green. N", ["The build is green."]],
			["The build is green. Next, the te", []],
			["The build is green. Next, the tests.\n\n", []],
			["The build is green. Next, the tests.\n\nL", ["Next, the tests."]],
		];
		for (const [text, said] of steps) assert.deepEqual(speakable.next(text), said, text);
		assert.deepEqual(speakable.next("The build is green. Next, the tests.\n\nLast", true), ["Last"]);
		assert.deepEqual(speakable.next("The build is green. Next, the tests.\n\nLast", true), [], "each only once");
	});

	it("waits where a mark may still become code, a link or a table", () => {
		for (const text of ["Use `a. B", "See [a. B", "An <a. B", "Not ~~a. B"])
			assert.deepEqual(new Speakable().next(`First. ${text}`), ["First."], text);
		assert.deepEqual(new Speakable().next("| a. B | c"), []);
	});

	it("says an item of a list before the list is over", () => {
		const speakable = new Speakable();
		assert.deepEqual(speakable.next("- One\n- T"), ["One"]);
		assert.deepEqual(speakable.next("- One\n- Two\n\nAnd"), ["Two"]);
	});

	it("passes over what was there, also a sentence begun, and goes on with the next", () => {
		for (const before of ["", "One. T", "One. Two. ", "One. Two. Th", "- One\n- T"]) {
			const speakable = new Speakable();
			speakable.skip(before);
			assert.deepEqual(speakable.next(before, false), [], before);
		}
		const speakable = new Speakable();
		speakable.skip("# Title\n\nOne. Tw");
		assert.deepEqual(speakable.next("# Title\n\nOne. Two. Three. Fo"), ["Three."]);
		assert.deepEqual(speakable.next("# Title\n\nOne. Two. Three. Four", true), ["Four"]);
	});
});
