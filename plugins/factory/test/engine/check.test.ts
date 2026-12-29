// The setup of a repository, and which ones there are.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { USED_UP } from "../../../shared/test/rate-limit.ts";
import { check } from "../../engine/check.ts";
import { repositories } from "../../engine/repositories.ts";
import type { RunProgram } from "../../engine/run.ts";
import { ASKS_FOR_A_PAUSE } from "../../engine/trouble.ts";
import { PlayedGitHub } from "./played-github.ts";
import { SETTINGS } from "./samples.ts";

let github: PlayedGitHub;
beforeEach(() => {
	github = new PlayedGitHub();
});
afterEach(() => github.remove());

function checkShop() {
	// What the agents' user may do is the machine's own (`agents-user.test.ts`): here it is shut in.
	const run: RunProgram = (program) =>
		program.program === "sh" ? Promise.resolve({ code: 0, stdout: "uid 1004\n", stderr: "" }) : github.run(program);
	return check(run, { repository: "acme/shop", folder: github.clone, settings: SETTINGS, pi: null });
}

describe("the check", () => {
	for (const [version, said] of [
		["2.30.6", "git version 2.30.6"],
		["2.24.3", "git version 2.24.3 (Apple Git-128)"],
		["1.99", "git version 1.99"],
	] as const)
		it(`names a git that is too old, and asks it nothing about the clone: ${version}`, async () => {
			github.gitSays = `${said}\n`;
			// With a git that is new enough this is an error: the folder is no clone.
			mkdirSync(github.clone);
			assert.deepEqual((await checkShop()).warnings, [
				{
					text: `git ${version} on this machine is too old: the factory needs 2.31 or newer, and starts nothing before that.`,
					url: "https://git-scm.com/downloads",
				},
			]);
		});

	for (const said of ["git version 2.31.0", "git version 2.45.1.windows.1", "git version 3.0", "git, my own"])
		it(`says nothing of a git that is new enough, or tells no version: ${said}`, async () => {
			github.gitSays = said;
			assert.deepEqual((await checkShop()).warnings, []);
		});

	it("says when gh can't upload pictures", async () => {
		github.uploads = false;
		assert.match(String((await checkShop()).warnings[0]?.text), /too old to put the pictures/);
	});

	it("says nothing when all is well", async () => {
		assert.deepEqual((await checkShop()).warnings, []);
	});

	it("says what is missing", async () => {
		github.repository.viewerPermission = "READ";
		github.rest["branches/main"] = { protected: false };
		github.refusals = {
			"labels/factory": { stderr: "gh: Not Found (HTTP 404)" },
			"rules/branches": { stderr: "gh: Resource not accessible (HTTP 403)" },
		};

		assert.deepEqual((await checkShop()).warnings, [
			{
				text: "@dana may only read acme/shop, so the factory can't push or merge there.",
				url: "https://github.com/acme/shop",
			},
			{
				text: "acme/shop has no label “factory”, and the factory can't make it: @dana may only read there. An issue is handed to the factory with it.",
				url: "https://github.com/acme/shop/labels",
			},
			{
				text: "The branch main of acme/shop is not protected on GitHub: anybody who may write can push to it without a review.",
				url: "https://github.com/acme/shop/settings/branches",
			},
		]);
	});

	it("makes the label where it is missing, and says nothing of it", async () => {
		github.refusals = { "labels/factory": { stderr: "gh: Not Found (HTTP 404)" } };

		assert.deepEqual((await checkShop()).warnings, []);
		const label = { name: "factory", color: "1d76db", description: "Handed to the factory" };
		assert.deepEqual(github.writes, [{ path: "repos/acme/shop/labels", ...label }]);
	});

	it("says why it can't make the label", async () => {
		github.refusals = {
			"labels/factory": { stderr: "gh: Not Found (HTTP 404)" },
			"POST repos/acme/shop/labels": { stderr: "gh: Repository was archived so is read-only. (HTTP 403)" },
		};
		assert.match((await checkShop()).warnings[0]?.text ?? "", /can't make it: .*archived/);
	});

	it("asks for no protection where GitHub offers none", async () => {
		github.rest["branches/main"] = { protected: false };
		const words = "gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)";
		github.refusals = { "rules/branches": { stderr: words } };
		assert.deepEqual((await checkShop()).warnings, []);
	});

	it("warns of an unprotected default branch until it is protected", async () => {
		github.rest["branches/main"] = { protected: false };
		const { warnings } = await checkShop();
		assert.deepEqual(
			warnings.map(({ url }) => url),
			["https://github.com/acme/shop/settings/branches"],
		);

		github.rest["branches/main"] = { protected: true };
		assert.deepEqual((await checkShop()).warnings, []);
	});

	it("takes a ruleset as protection too, if it guards the branch", async () => {
		github.rest["branches/main"] = { protected: false };
		github.rest["rules/branches/main"] = [[{ type: "deletion" }], [{ type: "pull_request" }]];
		assert.deepEqual((await checkShop()).warnings, []);

		github.rest["rules/branches/main"] = [[{ type: "deletion" }]];
		assert.equal((await checkShop()).warnings.length, 1);
	});

	it("is an error when GitHub has no time for the question about the rules", async () => {
		github.rest["branches/main"] = { protected: false };
		github.refusals = { "rules/branches": { stderr: USED_UP } };
		// Never that the branch has no protection, as of one who may not read the rules.
		await assert.rejects(checkShop(), { name: "Trouble", message: ASKS_FOR_A_PAUSE, retry: true });
	});

	it("is an error when the folder is no clone", async () => {
		mkdirSync(github.clone);
		await assert.rejects(checkShop(), { name: "Trouble", retry: false });
	});
});

it("the repositories are those the person may write to", async () => {
	const entry = (name: string, { push = true, private: isPrivate = false } = {}) => ({
		full_name: name,
		html_url: `https://github.com/${name}`,
		private: isPrivate,
		archived: false,
		fork: false,
		permissions: { push },
	});
	github.rest["user/repos?affiliation=owner,collaborator,organization_member&per_page=100"] = [
		[entry("acme/shop")],
		[entry("acme/bakery", { private: true }), entry("other/tool", { push: false })],
	];
	const rest = { archived: false, fork: false };

	assert.deepEqual(await repositories(github.run), {
		repositories: [
			{ repository: "acme/shop", url: "https://github.com/acme/shop", public: true, ...rest },
			{ repository: "acme/bakery", url: "https://github.com/acme/bakery", public: false, ...rest },
		],
	});
});
