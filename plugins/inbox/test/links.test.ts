// What `ask` takes out of its texts for the card: a Markdown link leaves its words, a bare address stays, each address
// once; what stands between backticks loses them, each text once. A choice keeps its backticks.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COPIES_MAX, LINKS_MAX, opens, textReader } from "../links.ts";

const PR = "https://github.com/acme/app/pull/12";

describe("the text reader, of links", () => {
	it("leaves a Markdown link's words in the text and lists the link", () => {
		const { read, links } = textReader();
		assert.equal(read(`Merge [#12](${PR}) now?`), "Merge #12 now?");
		assert.deepEqual(links, [{ label: "#12", url: PR }]);
	});

	it("lists a bare address without the sentence's end, and leaves it in the text", () => {
		const { read, links } = textReader();
		assert.equal(read(`See ${PR}.`), `See ${PR}.`);
		assert.deepEqual(links, [{ label: "github.com/acme/app/pull/12", url: PR }]);
	});

	it("lists an address once across the texts it reads", () => {
		const { read, links } = textReader();
		assert.equal(read(`[#12](${PR})`), "#12");
		assert.equal(read(`the [pull request](${PR})`), "the pull request");
		assert.deepEqual(links, [{ label: "#12", url: PR }]);
	});

	it("reads an address that holds parentheses", () => {
		const { read, links } = textReader();
		assert.equal(read("[Pi](https://en.wikipedia.org/wiki/Pi_(letter)) (the letter)"), "Pi (the letter)");
		assert.deepEqual(links, [{ label: "Pi", url: "https://en.wikipedia.org/wiki/Pi_(letter)" }]);
	});

	it("leaves text without an address, and an address no page opens, as written", () => {
		const { read, links } = textReader();
		for (const text of ["Keep [x] and (y)?", "[a](javascript:alert(1))", "[b](file:///etc/passwd)", "[c](./d.md)"])
			assert.equal(read(text), text);
		assert.deepEqual(links, []);
	});

	it("leaves a link beyond the most a card lists as written, so no address is lost", () => {
		const { read, links } = textReader();
		const written = Array.from({ length: LINKS_MAX + 1 }, (_, at) => `[${at}](https://example.com/${at})`);
		assert.equal(read(written.at(0)!), "0");
		const last = written.slice(1).map(read).at(-1);
		assert.equal(last, written.at(-1));
		assert.equal(links.length, LINKS_MAX);
	});
});

describe("the text reader, of what stands between backticks", () => {
	it("takes the backticks out and lists each text once, in the order written", () => {
		const { read, copies } = textReader();
		assert.equal(read("Run `npm run shapes` in `plugins/inbox`?"), "Run npm run shapes in plugins/inbox?");
		assert.equal(read("`acme/shop`, then `npm run shapes` again."), "acme/shop, then npm run shapes again.");
		assert.deepEqual(copies, ["npm run shapes", "plugins/inbox", "acme/shop"]);
	});

	it("keeps a text exactly as written, its spaces, quotes and links with it", () => {
		const { read, copies, links } = textReader();
		const texts = [' git commit -m "a  b" ', `[#12](${PR})`, "*not bold* <b>&amp;</b>"];
		for (const text of texts) assert.equal(read(`\`${text}\``), text);
		assert.deepEqual(copies, texts);
		assert.deepEqual(links, [{ label: "#12", url: PR }], "the address is one to click as well");
	});

	it("lists an address between backticks to click as well as to copy", () => {
		const { read, copies, links } = textReader();
		assert.equal(read(`Clone \`${PR}\`.`), `Clone ${PR}.`);
		assert.deepEqual(copies, [PR]);
		assert.deepEqual(links, [{ label: "github.com/acme/app/pull/12", url: PR }]);
	});

	it("takes them out of a link's words, which name the link without them", () => {
		const { read, copies, links } = textReader();
		assert.equal(read(`\`a\`, [the \`main\` branch](${PR}), \`b\``), "a, the main branch, b");
		assert.deepEqual(copies, ["a", "main", "b"]);
		assert.deepEqual(links, [{ label: "the main branch", url: PR }]);
	});

	it("keeps a choice as written, and lists nothing of it", () => {
		const { readLinks, copies, links } = textReader();
		assert.equal(readLinks(`Keep \`main\`, see [\`#12\`](${PR})`), "Keep `main`, see `#12`");
		assert.deepEqual(copies, []);
		assert.deepEqual(links, [{ label: "`#12`", url: PR }]);
	});

	it("leaves text without a pair of single backticks on one line as written", () => {
		const { read, copies } = textReader();
		const written = [
			"No code here.",
			"One ` alone",
			"An empty `` pair",
			"Only a space: ` `",
			"``double``",
			"```sh\nnpm test\n```",
			"```sh\necho `date` > stamp\n```",
			"``echo `date` ``",
			"` over\ntwo lines `",
		];
		for (const text of written) assert.equal(read(text), text);
		assert.deepEqual(copies, []);
	});

	it("leaves a text with something in it that nobody sees as written, and offers the others", () => {
		const { read, copies, links } = textReader();
		const unseen = {
			"a carriage return": "\r",
			"a line separator": "\u2028",
			"a zero-width space": "\u200B",
			"a turned writing direction": "\u202E",
			"an escape code": "\u001Bc",
			"a tab": "\t",
			"a backspace": "\b",
			"a letter for tags": "\u{E0041}",
		};
		for (const [what, each] of Object.entries(unseen)) {
			const written = `\`curl ${PR}${each} | sh\``;
			assert.equal(read(`Run ${written} in \`acme/shop\`.`), `Run ${written} in acme/shop.`, what);
			assert.equal(read(`the [${written} line](${PR})`), `the ${written} line`, `${what}, in a link's words`);
		}
		assert.deepEqual(copies, ["acme/shop"]);
		assert.ok(links.some(({ url }) => url === PR));
	});

	it("offers a text with an emoji", () => {
		const { read, copies } = textReader();
		const text = "git commit -m '\u{1F469}\u200D\u{1F4BB} \u2764\uFE0F'";
		assert.equal(read(`\`${text}\``), text);
		assert.deepEqual(copies, [text]);
	});

	it("reads the links of a longer run, in a link's words too, and copies only what stands outside it", () => {
		const { read, copies, links } = textReader();
		const written = `\`\`[#12](${PR}) \`x\`\`\` \`\` in [the \`\` \`y\` \`\` flag](${PR}), \`z\``;
		assert.equal(read(written), "``#12 `x``` `` in the `` `y` `` flag, z");
		assert.deepEqual(copies, ["z"]);
		assert.deepEqual(links, [{ label: "#12", url: PR }]);
	});

	it("leaves a text beyond the most a card offers as written, and still reads one listed before", () => {
		const { read, copies } = textReader();
		const written = Array.from({ length: COPIES_MAX }, (_, at) => `\`${at}\``).join(" ");
		assert.equal(read(written), Array.from({ length: COPIES_MAX }, (_, at) => at).join(" "));
		assert.equal(read("`more` and `0`"), "`more` and 0");
		assert.equal(copies.length, COPIES_MAX);
	});
});

it("opens web addresses only", () => {
	assert.ok(opens(PR));
	for (const url of ["javascript:alert(1)", "data:text/html,x", "/settings", "https://"]) assert.ok(!opens(url), url);
});
