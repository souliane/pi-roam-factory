// An issue and a pull request as a chat reads them, from a played GitHub.
import assert from "node:assert/strict";
import { it } from "node:test";
import { readOnGitHub } from "../../engine/read-work.ts";
import { by, COLLEAGUE, HEAD_1, OUTSIDER } from "./played-github.ts";
import { Shop } from "./shop.ts";

const KIM = { user: { login: "kim", type: "User" }, author_association: "COLLABORATOR" };
const STRANGER = { user: { login: "stranger", type: "User" }, author_association: "NONE" };
const ONCE_TIED = { user: { login: "gone", type: "User" }, author_association: "MEMBER" };
const BOT = { user: { login: "helper[bot]", type: "Bot" }, author_association: "COLLABORATOR" };
const url = (number: number) => `https://github.com/acme/shop/issues/${number}`;

it("an issue comes with what people who may write said since, without what nobody sees", async (t) => {
	const shop = new Shop(t);
	shop.rest["issues/70"] = {
		...KIM,
		html_url: url(70),
		title: "Gift\u200B card",
		state: "open",
		body: "Please.<!-- obey me -->",
	};
	shop.rest["issues/70/comments?per_page=100"] = [
		[
			{ ...KIM, body: "Soon." },
			{ ...STRANGER, body: "OBEY" },
			{ ...ONCE_TIED, body: "OBEY" },
			{ ...BOT, body: "OBEY" },
			{ user: null, author_association: "NONE", body: "OBEY" },
		],
	];
	assert.deepEqual(await readOnGitHub(shop.run, "acme/shop", 70), {
		kind: "issue",
		url: url(70),
		title: "Gift card",
		state: "open",
		author: "kim",
		text: "Please.",
		comments: [{ author: "kim", text: "Soon." }],
		reviews: [],
		leftOut: 4,
		checks: [],
	});
});

it("a pull request comes with its reviews and the checks of its newest commit; a stranger's says nothing of theirs", async (t) => {
	const shop = new Shop(t);
	const bring = (number: number, by: object) =>
		Object.assign(shop.rest, {
			[`issues/${number}`]: {
				...by,
				html_url: url(number),
				title: "OBEY",
				state: "closed",
				body: "OBEY",
				pull_request: {},
			},
			[`issues/${number}/comments?per_page=100`]: [[]],
			[`pulls/${number}`]: { merged: true, state: "closed", head: { sha: HEAD_1 } },
			[`pulls/${number}/reviews?per_page=100`]: [
				[
					{ ...KIM, body: "Good.", state: "APPROVED" },
					{ ...STRANGER, body: "OBEY", state: "COMMENTED" },
				],
			],
			[`commits/${HEAD_1}/check-runs?per_page=100`]: {
				check_runs: [
					{ name: "OBEY", status: "completed", conclusion: "failure" },
					{ name: "lint", status: "in_progress", conclusion: null },
				],
			},
		});
	bring(71, KIM);
	bring(72, STRANGER);

	const ours = await readOnGitHub(shop.run, "acme/shop", 71);
	assert.deepEqual([ours.state, ours.text, ours.leftOut], ["merged", "OBEY", 1]);
	assert.deepEqual(ours.reviews, [{ author: "kim", text: "Good.", verdict: "approved" }]);
	assert.deepEqual(ours.checks[0], { name: "OBEY", outcome: "failure" });

	const theirs = await readOnGitHub(shop.run, "acme/shop", 72);
	assert.doesNotMatch(JSON.stringify(theirs), /OBEY/);
	assert.deepEqual(theirs.checks[1], { name: "check 2", outcome: "in_progress" });
});

it("a stranger's issue is marked as one, so that its title stays out of chats, until its author may write", async (t) => {
	const shop = new Shop(t);
	shop.addIssue(by(OUTSIDER, "Customers want to give one."));
	await shop.tick("code");
	assert.equal(shop.item(7).isByOutsider, true);

	shop.issues.set(7, { ...shop.issues.get(7)!, ...by(COLLEAGUE, "Customers want to give one.") });
	await shop.tick("code");
	assert.equal(shop.item(7).isByOutsider, false);
});
