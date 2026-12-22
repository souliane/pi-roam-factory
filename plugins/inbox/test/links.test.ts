// The links `ask` takes out of its texts: a Markdown link leaves its words, a bare address stays, each address once.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LINKS_MAX, linkReader, opens } from "../links.ts";

const PR = "https://github.com/acme/app/pull/12";

describe("the link reader", () => {
	it("leaves a Markdown link's words in the text and lists the link", () => {
		const { read, links } = linkReader();
		assert.equal(read(`Merge [#12](${PR}) now?`), "Merge #12 now?");
		assert.deepEqual(links, [{ label: "#12", url: PR }]);
	});

	it("lists a bare address without the sentence's end, and leaves it in the text", () => {
		const { read, links } = linkReader();
		assert.equal(read(`See ${PR}.`), `See ${PR}.`);
		assert.deepEqual(links, [{ label: "github.com/acme/app/pull/12", url: PR }]);
	});

	it("lists an address once across the texts it reads", () => {
		const { read, links } = linkReader();
		assert.equal(read(`[#12](${PR})`), "#12");
		assert.equal(read(`the [pull request](${PR})`), "the pull request");
		assert.deepEqual(links, [{ label: "#12", url: PR }]);
	});

	it("reads an address that holds parentheses", () => {
		const { read, links } = linkReader();
		assert.equal(read("[Pi](https://en.wikipedia.org/wiki/Pi_(letter)) (the letter)"), "Pi (the letter)");
		assert.deepEqual(links, [{ label: "Pi", url: "https://en.wikipedia.org/wiki/Pi_(letter)" }]);
	});

	it("leaves text without an address, and an address no page opens, as written", () => {
		const { read, links } = linkReader();
		for (const text of ["Keep [x] and (y)?", "[a](javascript:alert(1))", "[b](file:///etc/passwd)", "[c](./d.md)"])
			assert.equal(read(text), text);
		assert.deepEqual(links, []);
	});

	it("leaves a link beyond the most a card lists as written, so no address is lost", () => {
		const { read, links } = linkReader();
		const written = Array.from({ length: LINKS_MAX + 1 }, (_, at) => `[${at}](https://example.com/${at})`);
		assert.equal(read(written.at(0)!), "0");
		const last = written.slice(1).map(read).at(-1);
		assert.equal(last, written.at(-1));
		assert.equal(links.length, LINKS_MAX);
	});
});

it("opens web addresses only", () => {
	assert.ok(opens(PR));
	for (const url of ["javascript:alert(1)", "data:text/html,x", "/settings", "https://"]) assert.ok(!opens(url), url);
});
