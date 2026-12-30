// A finished piece that was repaired onto another one, which then doesn't go out: nothing of that one may get to GitHub
// with it. Through the whole engine, with real git.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import type { Item, Start } from "../../engine/shapes.ts";
import { git, openOrigin } from "./played-git.ts";
import { PASS, Shop, startOf } from "./shop.ts";

const key = (number: number) => `acme/shop#${number}`;
const listOf = (folder: string, commit: string) => git(folder, "show", `${commit}:README.md`);

function write(folder: string, files: Readonly<Record<string, string>>): void {
	for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
	git(folder, "add", "--all");
}

/** The two commands of the finding, with the commits they name. */
function commandsOf({ facts }: Start): { readonly onto: string; readonly own: string } {
	const said = JSON.stringify(facts.findings);
	const [, onto = ""] = /`git reset --hard ([0-9a-f]{40})`/.exec(said) ?? [];
	const [, own = ""] = /`git cherry-pick ([0-9a-f]{40})`/.exec(said) ?? [];
	assert.ok(onto !== "" && own !== "", said);
	return { onto, own };
}

/** Its agent does as the finding says, and keeps the lines of both. */
function beginAnew(start: Start, number: number): void {
	const { onto, own } = commandsOf(start);
	git(start.folder, "reset", "--quiet", "--hard", onto);
	assert.throws(() => git(start.folder, "cherry-pick", own), "both changed the same line");
	write(start.folder, { "README.md": `${listOf(start.folder, onto)}\n- ${number}\n` });
	git(start.folder, "-c", "core.editor=true", "cherry-pick", "--continue");
}

/** Its agent merges all the same. */
function merge(start: Start, number: number): void {
	const { onto } = commandsOf(start);
	assert.throws(() => git(start.folder, "merge", "--quiet", onto));
	write(start.folder, { "README.md": `${listOf(start.folder, onto)}\n- ${number}\n` });
	git(start.folder, "commit", "--quiet", "--no-edit");
}

class Story {
	readonly shop: Shop;
	/** Somebody's own clone, to merge from. */
	readonly work: string;

	constructor(test: TestContext) {
		this.shop = new Shop(test, { realGit: true });
		this.work = openOrigin(this.shop);
		// The factory goes by GitHub's address, which here leads to the folder.
		writeFileSync(
			join(this.shop.folder, "gitconfig"),
			`[url "${this.shop.origin}"]\n\tinsteadOf = https://github.com/acme/shop\n`,
		);
	}

	/** It adds its line to the list and a file of its own, and passes its review. */
	async finished(number: number): Promise<void> {
		this.shop.addIssue({ number, title: `Piece ${number}` });
		const start = startOf(await this.shop.tick("code"));
		write(start.folder, { "README.md": `# Shop\n- ${number}\n`, [`${number}.txt`]: `${number}` });
		git(start.folder, "commit", "--quiet", "-m", "wip");
		await this.shop.finish("code", number, { kind: "pull request", title: `Piece ${number}`, text: "It adds one." });
		await this.passes(number);
	}

	async passes(number: number): Promise<void> {
		await this.shop.tick("review");
		await this.shop.finish("review", number, PASS);
		assert.equal(this.shop.item(number).state, "ready");
	}

	/** Shipping finds that it doesn't fit, and starts its repair. */
	async goesBack(number: number): Promise<Start> {
		await this.shop.tick("ship");
		assert.equal(this.shop.item(number).state, "findings");
		return startOf(await this.shop.tick("ship"));
	}

	async repaired(start: Start, number: number): Promise<void> {
		beginAnew(start, number);
		await this.shop.finish("ship", number, { answers: [] });
		await this.passes(number);
	}

	set(number: number, change: Partial<Item>): void {
		this.shop.items = this.shop.items.map((item) => (item.number === number ? { ...item, ...change } : item));
	}

	/** #7 is open, #8 was repaired onto it, and #9 onto the row with #8 in it. */
	async threeInARow(): Promise<void> {
		await this.finished(7);
		await this.shop.tick("ship");
		const [open] = this.shop.pulls.values();
		assert.ok(open !== undefined);
		open.headRefOid = git(this.shop.origin, "rev-parse", open.headRefName);
		this.shop.setChecks(open, "PENDING");
		for (const number of [8, 9]) {
			await this.finished(number);
			await this.repaired(await this.goesBack(number), number);
		}
	}

	/** Somebody gets `commit` into the default branch as GitHub may: written anew, under another number. */
	intoMain(commit: string): void {
		git(this.work, "fetch", "--quiet", "origin");
		git(this.work, "checkout", "--quiet", "-B", "main", "origin/main");
		git(this.work, "cherry-pick", commit);
		git(this.work, "push", "--quiet", "origin", "HEAD:main");
		this.shop.setMain("SUCCESS", git(this.work, "rev-parse", "HEAD"));
	}

	/** The newest pull request is merged: #7's, where no other one went out since. */
	merged(): void {
		const open = [...this.shop.pulls.values()].at(-1);
		assert.ok(open !== undefined);
		open.ended = "merged";
		this.intoMain(git(this.shop.origin, "rev-parse", open.headRefName));
	}

	/** The files that `number` brought to GitHub. */
	onGitHub(number: number): readonly string[] {
		const branch = this.shop.item(number).branch ?? "";
		return git(this.shop.origin, "diff", "--name-only", "main", branch).split("\n");
	}
}

/** How #8 comes to stay behind. */
const STAYS_BEHIND: Readonly<Record<string, (story: Story) => Promise<void> | void>> = {
	"is put on hold": ({ shop }) => {
		shop.onHold = [key(8)];
	},
	"gets a no": async (story) => {
		story.set(8, { state: "stuck" });
		// Heard by a loop that sends nothing.
		await story.shop.answer("review", 8, "stuck", "Leave it");
		assert.equal(story.shop.item(8).state, "declined");
	},
	"is closed": ({ shop }) => {
		shop.issues.get(8)!.open = false;
	},
	"stepped aside": (story) => {
		story.set(8, { state: "aside", secondTries: 1, since: story.shop.clockSays });
	},
};

describe("a piece that was repaired onto one which then stays behind", () => {
	for (const [how, happens] of Object.entries(STAYS_BEHIND))
		it(`brings its own part whole and no file of that one to GitHub, where that one ${how}`, async (t) => {
			const story = new Story(t);
			await story.threeInARow();
			await happens(story);
			story.merged();

			await story.repaired(await story.goesBack(9), 9);
			await story.shop.tick("ship");

			assert.deepEqual(story.onGitHub(9), ["9.txt", "README.md"]);
			const branch = story.shop.item(9).branch ?? "";
			assert.equal(listOf(story.shop.origin, branch), "# Shop\n- 7\n- 9");
			assert.equal(git(story.shop.origin, "show", `${branch}:9.txt`), "9");
		});

	it("brings no file of an older version of that one to GitHub, where a newer one was merged meanwhile", async (t) => {
		const story = new Story(t);
		await story.threeInARow();
		story.shop.onHold = [key(9)];
		story.merged();
		// Somebody else's line, so that #8 clashes, too. Its repair drops its file.
		write(story.work, { "README.md": "# Shop\n- 7\n- new\n" });
		git(story.work, "commit", "--quiet", "-m", "new");
		git(story.work, "push", "--quiet", "origin", "HEAD:main");
		story.shop.setMain("SUCCESS", git(story.work, "rev-parse", "HEAD"));
		const eight = await story.goesBack(8);
		beginAnew(eight, 8);
		git(eight.folder, "rm", "--quiet", "8.txt");
		write(eight.folder, { "README.md": "# Shop\n- 7\n- new\n- 8 anew\n" });
		git(eight.folder, "commit", "--quiet", "-m", "wip");
		await story.shop.finish("ship", 8, { answers: [] });
		await story.passes(8);
		await story.shop.tick("ship");
		story.merged();
		story.shop.onHold = [];

		merge(await story.goesBack(9), 9);
		await story.shop.finish("ship", 9, { answers: [] });

		const { state, branch } = story.shop.item(9);
		assert.deepEqual([state, git(story.shop.origin, "branch", "--list", branch ?? "")], ["findings", ""]);
		await story.repaired(startOf(await story.shop.tick("ship")), 9);
		await story.shop.tick("ship");
		assert.deepEqual(story.onGitHub(9), ["9.txt", "README.md"]);
	});

	it("is refused where its agent merges all the same, and is told the two commands again", async (t) => {
		const story = new Story(t);
		await story.threeInARow();
		story.shop.onHold = [key(8)];
		story.merged();
		const start = await story.goesBack(9);
		const told = commandsOf(start);

		merge(start, 9);
		await story.shop.finish("ship", 9, { answers: [] });

		const { state, branch } = story.shop.item(9);
		assert.deepEqual([state, git(story.shop.origin, "branch", "--list", branch ?? "")], ["findings", ""]);
		const next = startOf(await story.shop.tick("ship"));
		assert.deepEqual(commandsOf(next), told);
		assert.match(JSON.stringify(next.facts.findings), /work of others, or none of its own/);
		// Each counts among the ten for clashes: the one in the row, the refused one and this one.
		const { repairs, conflictRepairs } = story.shop.item(9);
		assert.deepEqual([repairs, conflictRepairs], [0, 3]);

		beginAnew(next, 9);
		await story.shop.finish("ship", 9, { answers: [] });
		await story.passes(9);
		await story.shop.tick("ship");
		assert.deepEqual(story.onGitHub(9), ["9.txt", "README.md"]);
	});
});
