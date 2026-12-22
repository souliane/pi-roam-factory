// The texts of the repository as pages: where their links lead, and which of them are wrong.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anchorsIn, linksIn } from "../links.ts";
import { type Files, faultsOf, pageOf, pageText, REPOSITORY } from "../pages.ts";

describe("the links of a text", () => {
	it("are those outside of code, in Markdown and in HTML", () => {
		const text = [
			'[a](a.md) ![b](b.png) `[c](c.md)` <img src="d.png">',
			"```md\n[e](e.md)\n```",
			"[f\ng](https://example.com/f)",
		];
		assert.deepEqual(linksIn(text.join("\n")), ["a.md", "b.png", "d.png", "https://example.com/f"]);
	});

	it("name a heading as GitHub does", () => {
		const text =
			"# What it can't do yet\n\n## `.factory/setup` and more\n\n## [Loops](a.md)\n\n## Loops\n\n```\n# none\n```\n";
		assert.deepEqual([...anchorsIn(text)], ["what-it-cant-do-yet", "factorysetup-and-more", "loops", "loops-1"]);
	});
});

describe("a page", () => {
	it("is made of the README, what lies in docs/ and each plugin's README", () => {
		const files = ["README.md", "docs/a.md", "plugins/x/README.md", "plugins/x/engine/README.md", "SECURITY.md"];
		assert.deepEqual(files.map(pageOf), ["index.md", "a.md", "plugins/x.md", "plugins/x-engine.md", "security.md"]);
		assert.deepEqual(["LICENSE", "docs/a.png", "evals/README.md"].map(pageOf), [null, null, null]);
	});

	it("links to other pages, to its pictures, and to the repository for the rest", () => {
		const text = "[a](docs/a.md#b) [p](docs/pictures/p.png) [l](LICENSE) [o](https://example.com) [h](#here)";
		assert.equal(
			pageText("README.md", text),
			`[a](a.md#b) [p](pictures/p.png) [l](${REPOSITORY}/blob/main/LICENSE) [o](https://example.com) [h](#here)`,
		);
		assert.equal(pageText("plugins/x/README.md", "[a](../../docs/a.md)"), "[a](../a.md)");
	});
});

describe("what is wrong", () => {
	const files: Files = new Map([
		["README.md", "[a](docs/a.md#there) ![p](docs/pictures/p.png) [s](scripts/)"],
		["docs/a.md", "# There\n\n[up](../README.md)"],
		["docs/pictures/p.png", null],
		["scripts/x.ts", null],
	]);

	it("is nothing when every link leads somewhere and every page is in the menu", () => {
		assert.deepEqual(faultsOf(files, ["index.md", "a.md"]), []);
	});

	it("is a link to nothing, a heading that is gone, a picture nobody shows and a page nobody finds", () => {
		const broken = new Map([...files, ["docs/a.md", "# Here\n\n[x](x.md)"], ["docs/pictures/q.png", null]] as const);
		assert.deepEqual(faultsOf(broken, ["index.md", "gone.md"]), [
			"README.md: docs/a.md#there names a heading that isn't there",
			"docs/a.md: x.md leads nowhere",
			"docs/pictures/q.png is shown on no page",
			"a.md isn't in the site's menu",
			"the site's menu names gone.md, which isn't there",
		]);
	});
});
