// One pull request in repair holds nobody up in a private repository, and is brought up to date before its merge.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { OurShop } from "./our-shop.ts";
import { git, openOrigin } from "./played-git.ts";
import { COLLEAGUE, HEAD_2, type PlayedPull, person } from "./played-github.ts";
import { BUILT } from "./public-shop.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

const HEAD_3 = "3".repeat(40);
const UP = "repos/acme/shop/pulls/12/update-branch";

const stateOf = (shop: Shop, ...numbers: number[]) => numbers.map((number) => shop.item(number).state);

const writesTo = (shop: OurShop, path: string) => shop.writes.filter((write) => write.path === path);

const mergesOf = (shop: OurShop, number: number) => writesTo(shop, `repos/acme/shop/pulls/${number}/merge`).length;

/** #12, built for #7, has a red check, and an agent repairs it. */
async function inRepair(t: TestContext) {
	const shop = new OurShop(t);
	await shop.passes(7, "Add a gift card");
	const first = shop.newest;
	shop.setChecks(first, "FAILURE");
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "fixing");
	return { shop, first };
}

/** Its repair pushed, and the checks of that run. */
async function repaired(shop: OurShop, first: PlayedPull): Promise<void> {
	shop.push(first, HEAD_2);
	shop.setChecks(first, "PENDING");
	await shop.finish("ship", 12);
}

/** #13 went past #12 and was merged. #12 passed its review again, and its checks are green. */
async function overtaken(t: TestContext) {
	const { shop, first } = await inRepair(t);
	await shop.passes(8, "Round the total");
	const second = shop.newest;
	await repaired(shop, first);
	await shop.tick("review");
	shop.setChecks(second, "SUCCESS");
	await shop.tick("ship");
	await shop.answer("ship", 13, "merge", "Merge");
	assert.equal(shop.item(13).state, "merged");
	await shop.finish("review", 12, PASS);
	shop.setChecks(first, "SUCCESS");
	shop.minutesATick = 1;
	return { shop, first };
}

/** GitHub says that `pull` lacks a commit of main, and takes the request to merge it in. */
function lacks(shop: OurShop, pull: PlayedPull): void {
	shop.rest[`compare/main...${pull.headRefOid}`] = { behind_by: 1 };
	shop.rest[`pulls/${pull.number}/update-branch`] = {};
}

/** Another pull request is merged on GitHub, beside those that are open. */
async function mergedBesides(shop: OurShop, change: Partial<PlayedPull> = {}): Promise<void> {
	const about = { number: 30, headRefName: "factory/30-name-the-tax", headRefOid: "9".repeat(40), ...change };
	const other = shop.addPull(about);
	await shop.tick("ship");
	other.ended = "merged";
	await shop.tick("ship");
}

function byItself(shop: OurShop): void {
	shop.settings = { ...shop.settings, merge: "by-itself" };
}

describe("one pull request of the factory's in repair", () => {
	it("is passed by what is finished behind it, together, and left as it is", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		const first = shop.newest;
		const head = first.headRefOid;
		shop.loopsOn = ["code", "review"];
		await shop.passes(8, "Round the total");
		await shop.passes(9, "Name the tax");
		shop.loopsOn = ["code", "review", "ship"];
		shop.setChecks(first, "FAILURE");
		await shop.tick("ship");

		assert.deepEqual(stateOf(shop, 12, 8, 9), ["fixing", "proposed", "proposed"]);
		assert.deepEqual([shop.pulls.size, shop.newest.title], [2, "Name the tax (and 1 more)"]);
		assert.deepEqual([first.headRefOid, writesTo(shop, "repos/acme/shop/pulls/12")], [head, []]);
	});

	it("counts again once it is back to its review, and no third one is opened", async (t) => {
		const { shop, first } = await inRepair(t);
		await shop.passes(8, "Round the total");
		const second = shop.newest;
		await repaired(shop, first);
		await shop.passes(9, "Name the tax");

		assert.deepEqual([...stateOf(shop, 12, 9), shop.pulls.size], ["reviewing", "ready", 2]);
		second.ended = "merged";
		await shop.tick("review");
		await shop.tick("ship");
		assert.deepEqual([shop.item(9).state, shop.pulls.size], ["ready", 2], "until one of the two is merged");
	});

	it("isn't named as what goes before a finished piece", async (t) => {
		const { shop } = await inRepair(t);
		await shop.passes(8, "Round the total");
		await shop.passes(9, "Name the tax");

		assert.match(shop.item(9).note, /One pull request is open at a time: #13 goes before it\./);
	});

	it("holds the line when a second one is in repair, too", async (t) => {
		const { shop } = await inRepair(t);
		await shop.passes(8, "Round the total");
		shop.setChecks(shop.newest, "FAILURE");
		await shop.tick("ship");
		assert.deepEqual(stateOf(shop, 12, 13), ["fixing", "fixing"]);
		await shop.passes(9, "Name the tax");

		assert.deepEqual([shop.item(9).state, shop.pulls.size], ["ready", 2]);
	});

	it("is passed also where a “Do this first” went out beside it", async (t) => {
		const { shop } = await inRepair(t);
		shop.first = ["acme/shop#8"];
		await shop.passes(8, "Round the total");
		await shop.passes(9, "Name the tax");
		assert.deepEqual(stateOf(shop, 8, 9), ["proposed", "ready"]);
		shop.newest.ended = "merged";
		await shop.tick("review");
		await shop.tick("ship");

		assert.deepEqual(stateOf(shop, 12, 8, 9), ["fixing", "merged", "proposed"]);
	});

	const LET_IN: Readonly<Record<string, (pull: PlayedPull) => void>> = {
		"is a draft": (pull) => {
			pull.isDraft = true;
		},
		"needs somebody's approval": (pull) => {
			pull.reviewDecision = "REVIEW_REQUIRED";
		},
	};
	for (const [why, stand] of Object.entries(LET_IN))
		it(`holds the line all the same where it ${why}`, async (t) => {
			const { shop, first } = await inRepair(t);
			stand(first);
			await shop.passes(8, "Round the total");

			assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
		});

	it("holds the line while the default branch is red, as its repair does", async (t) => {
		const shop = new OurShop(t);
		shop.setMain("FAILURE");
		shop.setChecks(shop.addPull({ headRefName: "factory/red-bbbbbbb", headRefOid: HEAD_2 }), "FAILURE");
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "fixing");
		await shop.passes(8, "Round the total");

		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
	});

	it("isn't in repair while GitHub only brings it up to date, so nothing passes it", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		const first = shop.newest;
		shop.setChecks(first, "FAILURE");
		lacks(shop, first);
		shop.minutesATick = 1;
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "findings");
		await shop.passes(8, "Round the total");

		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
	});

	it("is passed once an agent repairs it, after nothing came of GitHub's bringing it up", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		const first = shop.newest;
		shop.setChecks(first, "FAILURE");
		lacks(shop, first);
		shop.minutesATick = 1;
		await shop.tick("ship");
		shop.minutesATick = 10;
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "fixing");
		await shop.passes(8, "Round the total");

		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["proposed", 2]);
	});
});

describe("one that was open while another one of the factory's was merged", () => {
	it("is brought up to date once, and merged once that is green and reviewed", async (t) => {
		const { shop, first } = await overtaken(t);
		byItself(shop);
		lacks(shop, first);
		await shop.tick("ship");
		assert.deepEqual(writesTo(shop, UP), [{ path: UP, expected_head_sha: HEAD_2 }]);
		const { state, note } = shop.item(12);
		assert.deepEqual([state, note], ["ready", "GitHub merges what is new on main into it."]);
		await shop.tick("ship");
		assert.equal(mergesOf(shop, 12), 0, "not on the old checks");

		shop.push(first, HEAD_3);
		shop.setChecks(first, "PENDING");
		lacks(shop, first);
		await mergedBesides(shop);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		assert.equal(mergesOf(shop, 12), 0, "its checks still run");
		shop.setChecks(first, "SUCCESS");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, writesTo(shop, UP).length], ["merged", 1], "and not brought up again");
	});

	it("is merged in the same look where it lacks nothing", async (t) => {
		const { shop } = await overtaken(t);
		byItself(shop);
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, writesTo(shop, UP).length], ["merged", 0]);
	});

	const LATER: Readonly<Record<string, (shop: OurShop) => Promise<unknown>>> = {
		"its card is up": (shop) => shop.tick("ship"),
		"GitHub refused its merge": async (shop) => {
			byItself(shop);
			const stderr = "gh: Base branch was modified. Review and try the merge again. (HTTP 405)";
			shop.refusals = { "/merge": { stderr } };
			await shop.tick("ship");
			shop.refusals = {};
		},
	};
	for (const [when, goOn] of Object.entries(LATER))
		it(`is brought up by GitHub where it lacked nothing, and falls behind once ${when}`, async (t) => {
			const { shop, first } = await overtaken(t);
			await goOn(shop);
			first.mergeStateStatus = "BEHIND";
			lacks(shop, first);

			assert.equal(kinds(await shop.tick("ship")).includes("start"), false);
			assert.deepEqual([shop.item(12).state, writesTo(shop, UP).length], ["findings", 1]);
		});

	it("is asked about only once it was brought up to date", async (t) => {
		const { shop, first } = await overtaken(t);
		lacks(shop, first);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		shop.push(first, HEAD_3);
		await shop.tick("review");
		await shop.finish("review", 12, PASS);

		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.equal(shop.item(12).state, "asked-to-merge");
	});

	it("is asked for again where nothing came of it, and never merged on the old checks", async (t) => {
		const { shop, first } = await overtaken(t);
		byItself(shop);
		lacks(shop, first);
		await shop.tick("ship");
		shop.minutesATick = 10;
		await shop.tick("ship");

		assert.deepEqual([writesTo(shop, UP).length, mergesOf(shop, 12)], [2, 0]);
	});

	for (const question of ["compare/", "/update-branch"]) {
		it(`waits for the next look after a moment's trouble with ${question}`, async (t) => {
			const { shop, first } = await overtaken(t);
			byItself(shop);
			lacks(shop, first);
			shop.refusals = { [question]: { stderr: "gh: Bad Gateway (HTTP 502)" } };
			await assert.rejects(shop.tick("ship"), /Bad Gateway/);
			assert.equal(mergesOf(shop, 12), 0);
			shop.refusals = {};
			await shop.tick("ship");

			assert.deepEqual([shop.item(12).state, mergesOf(shop, 12)], ["ready", 0]);
			assert.equal(shop.item(12).note, "GitHub merges what is new on main into it.");
		});
	}

	it("steps aside with GitHub's words where GitHub won't merge it in", async (t) => {
		const { shop, first } = await overtaken(t);
		byItself(shop);
		lacks(shop, first);
		shop.refusals = { "/update-branch": { stderr: "gh: Changes must be made through a queue (HTTP 422)" } };
		await shop.tick("ship");

		assert.deepEqual([shop.item(12).state, mergesOf(shop, 12)], ["aside", 0]);
		assert.match(shop.item(12).note, /through a queue/);
	});

	it("lets one merge at a time, so that the next is brought up to date for it", async (t) => {
		const shop = new OurShop(t);
		shop.addPull({ headRefOid: HEAD_2 });
		const second = shop.addPull({ number: 13, headRefName: "factory/8-round-the-total", headRefOid: HEAD_3 });
		await shop.tick("review");
		await mergedBesides(shop);
		await shop.finish("review", 12, PASS);
		await shop.finish("review", 13, PASS);
		byItself(shop);
		await shop.tick("ship");
		assert.deepEqual([mergesOf(shop, 12), mergesOf(shop, 13)], [1, 0]);
		lacks(shop, second);
		await shop.tick("ship");

		assert.deepEqual([writesTo(shop, "repos/acme/shop/pulls/13/update-branch").length, mergesOf(shop, 13)], [1, 0]);
	});

	it("keeps the card “Merge?” that was up before, and its yes counts", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		const first = shop.newest;
		shop.setChecks(first, "SUCCESS");
		await shop.tick("review");
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "asked-to-merge");
		lacks(shop, first);
		await mergedBesides(shop);
		assert.deepEqual([shop.item(12).state, writesTo(shop, UP).length], ["asked-to-merge", 0]);
		await shop.answer("ship", 12, "merge", "Merge");

		assert.deepEqual([shop.item(12).state, writesTo(shop, UP).length], ["merged", 0]);
	});

	const LEFT: Readonly<Record<string, (shop: OurShop) => Promise<PlayedPull>>> = {
		"the merge came before it was opened": async (shop) => {
			await mergedBesides(shop);
			await shop.passes(7, "Add a gift card");
			const pull = shop.newest;
			shop.setChecks(pull, "SUCCESS");
			await shop.tick("review");
			return pull;
		},
		"the merged one is a colleague's": async (shop) => {
			const pull = shop.addPull({ headRefOid: HEAD_2 });
			await shop.tick("review");
			await mergedBesides(shop, { author: person(COLLEAGUE), headRefName: "kim/gift" });
			await shop.finish("review", 12, PASS);
			return pull;
		},
		"it isn't the factory's own, though handed over": async (shop) => {
			const labels = { pageInfo: { hasNextPage: false }, nodes: [{ name: "factory" }] };
			const pull = shop.addPull({ author: person(COLLEAGUE), headRefName: "kim/gift", headRefOid: HEAD_2, labels });
			await shop.tick("review");
			await mergedBesides(shop);
			await shop.finish("review", 12, PASS);
			return pull;
		},
		"everybody can read the repository": async (shop) => {
			shop.repository.isPrivate = false;
			const pull = shop.addPull({ headRefOid: HEAD_2 });
			await shop.tick("review");
			await mergedBesides(shop);
			await shop.finish("review", 12, PASS);
			return pull;
		},
	};
	for (const [why, stand] of Object.entries(LEFT))
		it(`is merged as ever where ${why}`, async (t) => {
			const shop = new OurShop(t);
			const pull = await stand(shop);
			byItself(shop);
			lacks(shop, pull);
			await shop.tick("ship");

			assert.equal(shop.item(pull.number).state, "merged");
			assert.equal(writesTo(shop, `repos/acme/shop/pulls/${pull.number}/update-branch`).length, 0);
		});
});

/** An agent built #`number` and wrote `text` into `file`, and its review passed. Answers its folder. */
async function builtForReal(shop: Shop, number: number, title: string, file: string, text: string): Promise<string> {
	shop.addIssue({ number, title });
	const { folder } = startOf(await shop.tick("code"));
	writeFileSync(join(folder, file), text);
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", title);
	await shop.finish("code", number, { ...BUILT, title });
	await shop.tick("review");
	await shop.finish("review", number, PASS);
	return folder;
}

/** Writes `file` on main at GitHub, as somebody's merge does. */
function onMain(shop: Shop, work: string, file: string, text: string): void {
	git(work, "fetch", "--quiet", "origin");
	git(work, "checkout", "--quiet", "--detach", "origin/main");
	writeFileSync(join(work, file), text);
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", `Write ${file}`);
	git(work, "push", "--quiet", "origin", "HEAD:main");
	shop.setMain("SUCCESS", git(work, "rev-parse", "HEAD"));
}

/** The pull request that was opened last, at the commit its branch really has. */
function opened(shop: Shop): PlayedPull {
	const pull = [...shop.pulls.values()].at(-1)!;
	shop.push(pull, git(shop.origin, "rev-parse", pull.headRefName));
	shop.setChecks(pull, "PENDING");
	return pull;
}

describe("a finished piece that was repaired to fit onto one of the factory's, with real git", () => {
	// Where main has moved, what it was repaired on is a commit that never went out: the other one was sent as it was.
	const ON = { "the commit that went out": false, "another commit of the same work": true };
	for (const [on, hasMainMoved] of Object.entries(ON))
		it(`waits while that one is repaired, and others pass, where it was repaired onto ${on}`, async (t) => {
			const shop = new Shop(t, { realGit: true });
			const work = openOrigin(shop);
			const way = `[url "${shop.origin}"]\n\tinsteadOf = https://github.com/acme/shop\n`;
			writeFileSync(join(shop.folder, "gitconfig"), way);
			shop.loopsOn = ["code", "review"];
			await builtForReal(shop, 7, "Add a gift card", "README.md", "# Gift cards\n");
			const folder = await builtForReal(shop, 8, "Round the total", "README.md", "# Round totals\n");
			if (hasMainMoved) onMain(shop, work, "news.md", "Open on Sundays.\n");
			shop.loopsOn = ["code", "review", "ship"];
			await shop.tick("ship");
			const first = opened(shop);
			const { facts } = startOf(await shop.tick("ship"));
			const said = JSON.stringify(facts.findings);
			const [, onto] = /`git reset --hard ([0-9a-f]{40})`/.exec(said)!;
			const [, own] = /`git cherry-pick ([0-9a-f]{40})`/.exec(said)!;
			assert.equal(onto === first.headRefOid, !hasMainMoved);
			git(folder, "reset", "--quiet", "--hard", onto!);
			assert.throws(() => git(folder, "cherry-pick", own!));
			writeFileSync(join(folder, "README.md"), "# Round totals of gift cards\n");
			git(folder, "add", "README.md");
			git(folder, "-c", "core.editor=true", "cherry-pick", "--continue");
			await shop.finish("ship", 8, { answers: [] });
			await shop.tick("review");
			await shop.finish("review", 8, PASS);
			shop.loopsOn = ["code", "review"];
			await builtForReal(shop, 9, "Name the tax", "tax.md", "VAT\n");
			shop.loopsOn = ["code", "review", "ship"];

			shop.setChecks(first, "FAILURE");
			await shop.tick("ship");

			assert.deepEqual(stateOf(shop, 12, 8, 9), ["fixing", "ready", "proposed"]);
			assert.equal(shop.pulls.size, 2);
			const second = opened(shop);
			assert.equal(second.title, "Name the tax");

			onMain(shop, work, "README.md", "# Gift cards\n");
			first.ended = "merged";
			second.ended = "merged";
			await shop.tick("ship");
			await shop.tick("ship");

			const last = opened(shop);
			assert.equal(last.title, "Round the total");
			assert.equal(git(shop.origin, "rev-list", "--count", `main..${last.headRefName}`), "1");
			assert.equal(git(shop.origin, "show", `${last.headRefName}:README.md`), "# Round totals of gift cards");
		});
});
