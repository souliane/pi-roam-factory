// Finished work leaves nothing behind, and no work is lost on the way.
import assert from "node:assert/strict";
import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { type Cleaned, cleanUp } from "../../engine/cleanup.ts";
import type { Item } from "../../engine/shapes.ts";
import type { Repository } from "../../engine/things.ts";
import { Trouble } from "../../engine/trouble.ts";
import { git, openOrigin, pushBranch, workFolder } from "./played-git.ts";
import { by, COLLEAGUE, nodes, OUTSIDER, type PlayedPull } from "./played-github.ts";
import { kinds, PASS, placeOf, Shop } from "./shop.ts";

const BRANCH = "factory/7-add-a-gift-card";
const FOLDER = workFolder("factory/7-add-a-gift-card");

type Built = {
	readonly shop: Shop;
	readonly pull: PlayedPull;
	readonly folder: string;
	/** Another clone, to push from. */
	readonly work: string;
};

/** Issue #7 was built, and its pull request #12 is open. */
async function built(test: TestContext): Promise<Built> {
	const shop = new Shop(test, { realGit: true });
	const work = openOrigin(shop);
	shop.addIssue();
	await shop.tick("code");
	const folder = placeOf(shop, FOLDER);
	const headRefOid = commit(folder, "Gift card");
	git(folder, "push", "--quiet", "origin", BRANCH);
	git(shop.origin, "update-ref", "refs/pull/12/head", headRefOid);
	const pull = shop.addPull({ headRefOid, isDraft: true });
	await shop.finish("code", 7);
	return { shop, pull, folder, work };
}

/** And #12 has its review. */
async function reviewed(test: TestContext): Promise<Built> {
	const all = await built(test);
	all.pull.isDraft = false;
	await all.shop.tick("review");
	await all.shop.finish("review", 12, PASS);
	return all;
}

function commit(folder: string, text: string): string {
	writeFileSync(join(folder, "gift.py"), text);
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", text);
	return git(folder, "rev-parse", "HEAD");
}

/** Every branch there is, in the clone and on GitHub. */
function branchesOf(shop: Shop): readonly string[] {
	const all = [shop.clone, shop.origin].map((place) =>
		git(place, "for-each-ref", "--format=%(refname:short)", "refs/heads"),
	);
	return all.join("\n").split("\n");
}

describe("finished work", () => {
	it("leaves no folder and no branch after a merge, also when it was squashed", async (t) => {
		const { shop, pull, folder, work } = await built(t);
		pushBranch(work, "main", "Gift card (#12)");
		pull.ended = "merged";

		await shop.tick("code");

		assert.equal(existsSync(folder), false);
		assert.deepEqual(branchesOf(shop), ["main", "main"]);
		assert.equal(shop.item(7).leftovers, null);
	});

	it("starts from the newest main when its issue is opened again", async (t) => {
		const { shop, pull, folder, work } = await built(t);
		const newest = pushBranch(work, "main", "Gift card (#12)");
		pull.ended = "merged";
		await shop.tick("code");

		const issue = shop.issues.get(7);
		assert.ok(issue);
		issue.timelineItems.nodes = [{ createdAt: "2026-12-22T10:35:00Z" }];
		await shop.tick("code");

		assert.equal(git(folder, "rev-parse", "HEAD"), newest);
	});

	it("keeps its branch on GitHub when it was closed without a merge", async (t) => {
		const { shop, folder } = await built(t);
		const issue = shop.issues.get(7);
		assert.ok(issue);
		issue.open = false;

		await shop.tick("code");

		assert.equal(existsSync(folder), false);
		assert.deepEqual(new Set(branchesOf(shop)), new Set([BRANCH, "main"]));
	});

	it("waits a tick when its session is still at work", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		const issue = shop.addIssue();
		await shop.tick("code");
		issue.open = false;

		assert.deepEqual(kinds(await shop.tick("code")), ["stop"]);
		assert.equal(existsSync(placeOf(shop, FOLDER)), true);

		shop.loopIsOn = false;
		await shop.tick("review");
		assert.equal(existsSync(placeOf(shop, FOLDER)), false);
		assert.equal(shop.item(7).leftovers, null);
	});

	for (const [what, leave] of [
		["commits nobody pushed", (folder: string) => void commit(folder, "Never pushed")],
		["changes nobody committed", (folder: string) => writeFileSync(join(folder, "more.py"), "half done")],
		[
			"a new file nobody committed, where git is told to show none",
			(folder: string) => {
				git(folder, "config", "status.showUntrackedFiles", "no");
				writeFileSync(join(folder, "more.py"), "half done");
			},
		],
		[
			"commits on no branch",
			(folder: string) => {
				git(folder, "switch", "--quiet", "--detach");
				commit(folder, "On no branch");
			},
		],
	] as const)
		it(`is kept for the days with ${what}, says so, and then goes`, async (t) => {
			const { shop, pull, folder } = await built(t);
			leave(folder);
			pull.ended = "merged";

			const { warnings } = await shop.tick("code");
			assert.equal(existsSync(folder), true);
			assert.match(
				String(shop.item(7).leftovers),
				/holds work that is not on GitHub. It is kept until 2026-12-25\.$/,
			);
			assert.deepEqual(warnings, [], "nothing failed");

			shop.items = shop.items.map((item) => ({ ...item, since: "2026-12-19T09:00:00.000Z" }));
			await shop.tick("code");
			assert.equal(existsSync(folder), false);
			assert.deepEqual(branchesOf(shop), ["main", "main"]);
		});

	it("is never thrown away while its issue isn't done", async (t) => {
		const { shop, pull, folder } = await reviewed(t);
		commit(folder, "Never pushed");
		pull.ended = "closed";
		await shop.tick("review");
		shop.items = shop.items.map((item) => ({ ...item, since: "2026-12-01T09:00:00.000Z" }));

		await shop.tick("review");

		assert.equal(existsSync(folder), true);
		assert.match(String(shop.item(12).leftovers), /kept until all work on its branch is done/);
	});

	it("keeps its branch on GitHub when somebody pushed to it after the merge", async (t) => {
		const { shop, pull, work } = await built(t);
		git(work, "fetch", "--quiet");
		pushBranch(work, BRANCH, "one more");
		pull.ended = "merged";

		await shop.tick("code");

		assert.match(String(shop.item(7).leftovers), /Somebody pushed to its branch/);
		assert.ok(branchesOf(shop).includes(BRANCH));
	});

	it("keeps its branch on GitHub while another pull request goes into it", async (t) => {
		const { shop, pull } = await built(t);
		const next = shop.addPull({ number: 13, headRefName: "kim/next", baseRefName: BRANCH, isDraft: true });
		pull.ended = "merged";
		await shop.tick("code");
		assert.match(String(shop.item(7).leftovers), /Another pull request goes into its branch/);

		next.baseRefName = "main";
		await shop.tick("code");
		assert.equal(shop.item(7).leftovers, null);
		assert.deepEqual(branchesOf(shop), ["main", "main"]);
	});

	it("is tried again until it worked, and a failure is a warning that stops nothing", async (t) => {
		const { shop, pull, folder } = await reviewed(t);
		const lock = join(shop.clone, ".git", "refs", "heads", `${BRANCH}.lock`);
		writeFileSync(lock, "");
		pull.ended = "merged";

		const { warnings } = await shop.tick("review");
		assert.equal(shop.item(12).state, "merged");
		assert.match(String(warnings[0]?.text), /^#12: It could not be cleaned up: git said: /);

		rmSync(lock);
		await shop.tick("review");
		assert.equal(shop.item(12).leftovers, null);
		assert.equal(existsSync(folder), false);
		assert.deepEqual(branchesOf(shop), ["main", "main"]);
	});

	it("doesn't touch our work for a stranger's pull request with a branch of the same name", async (t) => {
		const { shop, folder } = await built(t);
		const fork = { isCrossRepository: true, headRepositoryOwner: { login: OUTSIDER } };
		const other = shop.addPull({ ...by(OUTSIDER), ...fork, number: 20, headRefName: BRANCH, isDraft: true });
		await shop.tick("review");
		other.ended = "merged";

		await shop.tick("review");

		assert.equal(shop.item(20).leftovers, null);
		assert.equal(existsSync(folder), true);
		assert.ok(branchesOf(shop).includes(BRANCH));
	});

	it("goes for one stranger's pull request while another's is still reviewed", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const fork = { isCrossRepository: true, headRepositoryOwner: { login: OUTSIDER } };
		for (const number of [20, 21]) {
			const headRefOid = pushBranch(work, `stranger-${number}`, `Change ${number}`);
			git(shop.origin, "update-ref", `refs/pull/${number}/head`, headRefOid);
			shop.addPull({ ...by(OUTSIDER), ...fork, number, headRefOid });
		}
		await shop.tick("review");
		for (const number of [20, 21]) await shop.answer("review", number, "outsider", "Yes, go ahead");
		await shop.finish("review", 20, PASS);
		assert.equal(existsSync(placeOf(shop, "review-20")), true);
		const pull = shop.pulls.get(20);
		assert.ok(pull);
		pull.ended = "closed";

		await shop.tick("review");

		assert.equal(shop.item(21).state, "reviewing");
		assert.equal(existsSync(placeOf(shop, "review-20")), false);
		assert.equal(existsSync(placeOf(shop, "review-21")), true);
		assert.equal(shop.item(20).leftovers, null);
	});

	it("keeps what somebody committed in the folder of a review", async (t) => {
		const { shop, pull } = await built(t);
		pull.isDraft = false;
		await shop.tick("review");
		const own = commit(placeOf(shop, "review-12"), "A repair");
		await shop.finish("review", 12, PASS);
		pull.ended = "merged";

		await shop.tick("review");
		assert.equal(existsSync(placeOf(shop, "review-12")), false);
		assert.equal(git(shop.clone, "for-each-ref", "--format=%(objectname)", "refs/factory"), own);
		assert.match(String(shop.item(12).leftovers), /Somebody committed something in the folder of its review/);

		await shop.tick("code");
		shop.items = shop.items.map((item) => ({ ...item, since: "2026-12-19T09:00:00.000Z" }));
		await shop.tick("review");
		assert.equal(git(shop.clone, "for-each-ref", "refs/factory"), "");
	});

	it("takes the folder of a colleague's pull request with the label away, but not the branch on GitHub", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		const headRefOid = pushBranch(work, "kim/voucher", "Voucher");
		const change = { headRefName: "kim/voucher", headRefOid, labels: nodes({ name: "factory" }) };
		const pull = shop.addPull({ ...by(COLLEAGUE), ...change });
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		const [folder] = [...shop.started.values()].map((start) => start.folder);
		assert.ok(folder && existsSync(folder));
		const later = pushBranch(work, "kim/voucher", "Voucher, better");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		shop.push(pull, later);
		await shop.finish("ship", 12);
		pull.ended = "merged";

		await shop.tick("ship");

		assert.equal(existsSync(folder), false);
		assert.deepEqual(branchesOf(shop), ["main", "kim/voucher", "main"]);
	});

	it("leaves the branch of a colleague's merged pull request alone", async (t) => {
		const { shop, work } = await built(t);
		const headRefOid = pushBranch(work, "kim/voucher", "Voucher");
		const other = shop.addPull({ number: 21, headRefName: "kim/voucher", headRefOid, isDraft: true });
		await shop.tick("review");
		other.ended = "merged";

		await shop.tick("review");

		assert.equal(shop.item(21).leftovers, null);
		assert.ok(branchesOf(shop).includes("kim/voucher"));
	});

	it("never takes a branch that was there before the factory came", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const work = openOrigin(shop);
		git(shop.folder, "clone", "--quiet", shop.origin, shop.clone);
		const headRefOid = pushBranch(work, "fix-login", "Fix");
		git(work, "push", "--quiet", "origin", "HEAD:refs/pull/12/head");
		git(shop.clone, "fetch", "--quiet");
		git(shop.clone, "switch", "--quiet", "-c", "fix-login", "origin/fix-login");
		const own = commit(shop.clone, "My next idea");
		git(shop.clone, "switch", "--quiet", "main");
		const pull = shop.addPull({ headRefName: "fix-login", headRefOid, labels: nodes({ name: "factory" }) });
		shop.setChecks(pull, "FAILURE");
		await shop.tick("ship");
		await shop.finish("ship", 12);
		pull.ended = "merged";
		await shop.tick("ship");
		shop.items = shop.items.map((item) => ({ ...item, since: "2026-12-01T09:00:00.000Z" }));

		await shop.tick("ship");

		assert.equal(shop.item(12).leftovers, null);
		assert.equal(git(shop.clone, "rev-parse", "fix-login"), own);
		assert.equal(existsSync(shop.started.get("acme/shop#12")?.folder ?? ""), false);
	});

	it("is looked at again when the clone was away for a while", async (t) => {
		const { shop, pull, folder } = await built(t);
		pull.ended = "merged";
		renameSync(shop.clone, `${shop.clone}-away`);
		const { warnings } = await shop.tick("code");
		assert.match(String(shop.item(7).leftovers), /the clone .* isn't there/);
		assert.equal(warnings.length, 1);

		renameSync(`${shop.clone}-away`, shop.clone);
		await shop.tick("code");
		assert.equal(shop.item(7).leftovers, null);
		assert.equal(existsSync(folder), false);
	});

	it("has nothing to clean where no session ever worked", async (t) => {
		const shop = new Shop(t, { realGit: true });
		const pull = shop.addPull({ isDraft: true });
		await shop.tick("review");
		pull.ended = "merged";

		assert.deepEqual((await shop.tick("review")).warnings, []);
		assert.equal(shop.item(12).leftovers, null);
	});
});

/** What a clone is asked to take away. It has a guard of its own behind these, which real git would hide them with. */
describe("what may be taken away", () => {
	const REPOSITORY: Repository = {
		name: "acme/shop",
		url: "https://github.com/acme/shop",
		defaultBranch: "main",
		viewer: "robin",
		viewerName: "Robin",
		viewerEmail: "robin@example.com",
		mayWrite: true,
		isPublic: false,
		mergeMethod: "squash",
		newest: { head: "0", checks: "green", redChecks: [] },
	};
	const WORK: Item = {
		key: "acme/shop#12",
		kind: "pull",
		number: 12,
		title: "Add a gift card",
		url: null,
		state: "merged",
		head: "c1",
		branch: BRANCH,
		tries: 0,
		rounds: 0,
		shown: null,
		checked: null,
		groundwork: null,
		isByOutsider: false,
		since: "2026-12-22T09:00:00.000Z",
		note: "",
		weakened: [],
		secret: null,
		setupFails: null,
		visible: [],
		forPerson: null,
		repairedHead: null,
		told: null,
		leftovers: null,
	};
	const PULL = {
		number: 12,
		user: { login: "robin" },
		merged_at: "2026-12-22T10:00:00Z",
		head: { sha: "c1", repo: { full_name: "acme/shop" } },
	};

	async function asked(work: Partial<Item>, pull: object | null = PULL, clone: Partial<Cleaned> = {}) {
		const removed: string[] = [];
		const all = async (what: string) => removed.push(what) > 0;
		const { left, failed } = await cleanUp(
			async ({ args }) => {
				const isList = args.join(" ").includes("pulls?");
				return { code: 0, stdout: JSON.stringify(isList ? [pull].filter(Boolean) : pull), stderr: "" };
			},
			REPOSITORY,
			{
				folderOf: () => "/work/folder",
				hasFolderFor: async () => false,
				removeCheck: async () => {
					removed.push("check");
				},
				removeReview: () => all("review"),
				removeWork: () => all("work"),
				removeFromGitHub: (branch, head) => all(`${branch} at ${head} on GitHub`),
				...clone,
			},
			{ ...WORK, ...work },
			{ keptUntil: "2026-12-25", isBuiltOn: false },
		);
		return { removed, left, failed };
	}

	const nothingLeft = { left: null, failed: false };

	it("is all of our own merged pull request, and an issue has no review", async () => {
		const branch = `${BRANCH} at c1 on GitHub`;
		assert.deepEqual(await asked({}), { removed: ["review", "work", branch], ...nothingLeft });
		assert.deepEqual(await asked({ kind: "issue", number: 7 }), {
			removed: ["check", "work", branch],
			...nothingLeft,
		});
	});

	it("is no more than the review where the branch isn't ours and has no folder, or there is none", async () => {
		assert.deepEqual(await asked({ branch: "fix-login" }), { removed: ["review"], ...nothingLeft });
		assert.deepEqual(await asked({ branch: null }), { removed: ["review"], ...nothingLeft });
	});

	it("is no more than the review where the branch is a fork's, whatever its name", async () => {
		const fork = { ...PULL, head: { sha: "c1", repo: { full_name: "somebody/shop" } } };
		assert.deepEqual(await asked({}, fork), { removed: ["review"], ...nothingLeft });
	});

	it("is never the branch on GitHub before GitHub shows the merge", async () => {
		const open = { ...PULL, merged_at: null };
		assert.deepEqual(await asked({}, open), {
			removed: ["review", "work"],
			left: "GitHub doesn't show yet that it was merged, so its branch there stays for now.",
			failed: false,
		});
		// Of an issue it is a newer pull request on the same branch: that one's branch, and nothing to wait for.
		assert.deepEqual(await asked({ kind: "issue", number: 7 }, open), { removed: ["check", "work"], ...nothingLeft });
	});

	it("is never the branch on GitHub of what wasn't merged, isn't ours, or somebody else proposed", async () => {
		const local = { removed: ["review", "work"], ...nothingLeft };
		assert.deepEqual(await asked({ state: "closed" }), local);
		assert.deepEqual(await asked({}, { ...PULL, user: { login: "kim" } }), local);
		const inOurFolder = { hasFolderFor: async () => true };
		assert.deepEqual(await asked({ branch: "fix-login" }, PULL, inOurFolder), local);
		assert.deepEqual(await asked({ kind: "issue", number: 7 }, null), { removed: ["check", "work"], ...nothingLeft });
	});

	it("is not the folder with work that is nowhere else, which is named", async () => {
		const unsaved = { removeWork: async () => false, folderOf: (_work: unknown, task: string) => `/work/${task}` };
		assert.deepEqual(await asked({}, PULL, unsaved), {
			removed: ["review"],
			left: "The folder /work/code holds work that is not on GitHub. It is kept until 2026-12-25.",
			failed: false,
		});
	});

	it("is told as a failure where git or GitHub refuses, and a mistake of ours isn't hidden as one", async () => {
		const failing = (error: Error) => ({ removeReview: () => Promise.reject(error) });
		assert.deepEqual(await asked({}, PULL, failing(new Trouble("git said: no"))), {
			removed: [],
			left: "It could not be cleaned up: git said: no",
			failed: true,
		});
		await assert.rejects(asked({}, PULL, failing(new TypeError("a mistake"))), TypeError);
	});
});
