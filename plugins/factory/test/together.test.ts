// The whole factory with its real engine, a played GitHub and real git: a labelled issue goes all the way to a merged pull
// request, with a scripted model doing what an agent would.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT, type JsonObject, until } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import { tick } from "../engine/tick.ts";
import { ENGINE, type Engine } from "../engine-call.ts";
import { lookAt } from "../look-at-change.ts";
import type { Look } from "../stranger-review.ts";
import { git, openOrigin, pushBranch } from "./engine/played-git.ts";
import { by, OUTSIDER, PlayedGitHub } from "./engine/played-github.ts";
import { resultsOf, type Step, World } from "./kit.ts";

const BRANCH = "factory/7-add-a-gift-card";

let world: World;
let github: PlayedGitHub;
/** Where the tests commit and push from. */
let work: string;
let factory: FactoryId | undefined;
/** Whether the repository's own setup runs. */
let setsUp = false;
/** The shipped engine, its gh played; git and the folders are real. It waits for nobody: this GitHub is never behind. */
const shipped: Engine = {
	tick: (_run, given) => tick(github.run, { ...given, folder: github.clone }, async () => {}),
	glance: (_run, asked) => ENGINE.glance(github.run, asked),
	check: (_run, given) => ENGINE.check(github.run, { ...given, folder: github.clone }),
	repositories: async () => ({ repositories: [] }),
	onGitHub: (_run, ...asked) => ENGINE.onGitHub(github.run, ...asked),
	room: async () => ({ kind: "free" }),
	newestSkillSet: ENGINE.newestSkillSet,
	fetchSkillSet: ENGINE.fetchSkillSet,
	linkSkillSets: ENGINE.linkSkillSets,
	setUp: async (_run, folder, goesTo) => (setsUp ? ENGINE.setUp(github.run, folder, goesTo) : { kind: "none" }),
	rulesTouched: ENGINE.rulesTouched,
	ruleText: ENGINE.ruleText,
	askedFrom: ({ since }) => since,
};
beforeEach(async () => {
	setsUp = false;
	world = await World.open();
	github = new PlayedGitHub();
	github.repository.isPrivate = true;
	work = openOrigin(github);
	// What the factory sends to its address arrives in the played one.
	const way = `[url "${github.folder}/acme/"]\n\tinsteadOf = https://github.com/acme/\n`;
	writeFileSync(join(github.folder, "gitconfig"), way);
	world.play(shipped);
});
afterEach(async (t) => {
	if (!(t as unknown as { passed: boolean }).passed && factory !== undefined) await sayWhatHappened(factory);
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
	github?.remove();
});

/** From here on everybody can read acme/shop. */
function goesPublic(): void {
	github.repository.isPrivate = false;
	github.rest["user/repos?affiliation=owner,collaborator,organization_member&per_page=100"] = [[]];
}

/** A wait that timed out says little: what the loops and the agents said last says why. */
async function sayWhatHappened(factory: FactoryId): Promise<void> {
	const seen = await world.with(factory, async (held, ctx) => ({
		runs: await until(held.runs!, () => true, ctx),
		board: await until(held.board!, () => true, ctx),
	}));
	console.error(JSON.stringify(seen, null, 1));
	const sessions = seen.board.rows.flatMap(({ building, review }) => [building, review]);
	for (const session of sessions.filter((each) => each !== null))
		console.error(resultsOf(await world.transcript(session, "what it saw", () => true)));
}

it("takes a labelled issue to a merged pull request whose checks take longer than its review", async () => {
	github.addIssue();
	const build: Step = {
		tool: "bash",
		input: {
			command:
				"printf 'gift card\\n' > gift.txt && git add . && " +
				"git -c user.name=Dana -c user.email=dana@acme.example commit -qm 'Add a gift card'",
		},
	};
	const words = {
		title: "Add a gift card",
		text: "A gift card, as asked for in #7.",
		others: "Not looked, since it is one more kind of item.",
	};
	factory = await world.factory([build, { tool: "souliane__factory__code__pull_request", input: words }, "Pushed."]);
	const made = factory;
	await world.only(made, "code");
	const [built] = await world.board(made, "that it waits for its review", (rows) => rows[0]?.state === "built");
	assert.equal(github.pulls.size, 0, "nothing is on GitHub yet");

	const report = {
		verdict: "pass",
		summary: "Adds the gift card.",
		findings: [{ text: "A shorter name would do.", blocking: false }],
		asked: [{ what: "A gift card", done: true, how: "gift.txt is there" }],
		no_proof: "Only a text was added.",
	};
	const model = await world.model([{ tool: "souliane__factory__review__report", input: report }, "Reviewed."]);
	await world.with(made, (held, ctx) => held.changeSettings!({ model }, ctx));
	await world.only(made, "review");
	await world.board(made, "that it passed", (rows) => rows[0]?.state === "ready");
	await world.only(made, "ship");
	await world.board(made, "the pull request", (rows) => rows.some(({ state }) => state === "proposed"));
	const [number, pull] = [...github.pulls][0]!;
	assert.deepEqual([pull.title, pull.headRefName, pull.ended], [words.title, BRANCH, null]);
	assert.match(pull.body, /Closes #7/);
	pull.headRefOid = git(github.origin, "rev-parse", BRANCH);
	git(github.origin, "update-ref", `refs/pull/${number}/head`, pull.headRefOid);
	github.setChecks(pull, "PENDING");
	await world.only(made, "review");
	await world.ran(made, "review");
	const lines = await world.board(made, "that it was read", (rows) =>
		rows.some((row) => row.number === number && row.state === "ready"),
	);
	const line = lines.find((row) => row.number === number)!;
	const { review } = lines.find((row) => row.number === 7)!;
	assert.notEqual(review, built!.building, "a session that wrote none of it");
	assert.equal(pull.own.nodes.length, 1);
	assert.equal(line.note, "The review passed. Not merged yet: its checks still run.");

	await world.only(made, "ship");
	await world.ran(made, "ship");
	await world.cards(0);
	github.setChecks(pull, "SUCCESS");
	await world.ran(made, "ship");
	const [card] = await world.cards(1);
	assert.equal(pull.ended, null, "nothing is merged before the yes");
	await world.settle(card!.request, (card!.input as { choices: string[] }).choices[0]);
	await world.board(made, "the merge", (rows) => rows.some((row) => row.number === number && row.state === "merged"));
	assert.equal(pull.ended, "merged");
	assert.ok(readFileSync(join(github.clone, "README.md"), "utf8").length > 0, "the clone stays");
});

for (const isPublic of [false, true])
	it(`takes a labelled issue of a ${isPublic ? "public" : "private"} repository to its merge with every loop on, and nobody presses anything but the yes`, async () => {
		if (isPublic) goesPublic();
		/** What is on GitHub before a reviewer has passed anything. */
		const early: unknown[] = [];
		/** Of all commits that a pull request brought. */
		const messages: string[] = [];
		const arrived = new Set<number>();
		// As GitHub does with a pull request that was just opened: its checks run, and are done a moment later.
		const arrive = () => {
			for (const [number, pull] of github.pulls) {
				if (arrived.has(number)) continue;
				arrived.add(number);
				pull.headRefOid = git(github.origin, "rev-parse", BRANCH);
				messages.push(git(github.origin, "log", "--format=%s", `main..${BRANCH}`));
				git(github.origin, "update-ref", `refs/pull/${number}/head`, pull.headRefOid);
				github.setChecks(pull, "PENDING");
				setTimeout(() => github.setChecks(pull, "SUCCESS"), 8000);
			}
		};
		world.play({
			...shipped,
			tick: async (run, given) => {
				const output = await shipped.tick(run, given);
				if (output.items.some(({ state }) => state === "built" || state === "reviewing"))
					early.push(...github.writes, ...github.pulls.keys());
				arrive();
				return output;
			},
		});
		github.addIssue();
		const build =
			"printf 'gift card\\n' > gift.txt && git add . && " +
			"git -c user.name=Dana -c user.email=dana@acme.example commit -qm 'Peter wants it by Monday'";
		const words = {
			title: "Add a gift card",
			text: "A gift card, as asked for in #7.",
			others: "Not looked, since it is one more kind of item.",
		};
		const report = {
			verdict: "pass",
			summary: "Adds the gift card.",
			findings: [],
			asked: [{ what: "A gift card", done: true, how: "gift.txt is there" }],
			no_proof: "Only a text was added.",
			...(isPublic ? { tells: { owner: [], examples: [], weakness: [], unread: [] } } : {}),
		};
		const made = await world.factory([
			{ tool: "bash", input: { command: build } },
			{ tool: "souliane__factory__code__pull_request", input: words },
			"Pushed.",
		]);
		factory = made;
		const { provider, model } = await world.model([
			{ tool: "souliane__factory__review__report", input: report },
			"Reviewed.",
		]);
		await world.with(made, (held, ctx) => held.changeStep!({ step: "review", model: { provider, model } }, ctx));
		await world.with(made, (held, ctx) => held.choosePreset!({ preset: "working" }, ctx));

		const [card] = await world.cards(1);
		await world.settle(card!.request, (card!.input as { choices: string[] }).choices[0]);
		await world.board(made, "the merge", (rows) => rows.some((row) => row.number === 12 && row.state === "merged"));
		assert.equal(pullOf(12).ended, "merged");
		assert.deepEqual(early, [], "GitHub hears nothing before the review has passed");
		assert.deepEqual(messages, [words.title]);
		assert.doesNotMatch(JSON.stringify([...github.writes, ...github.reviews.values()]), /Peter|Adds the gift card/);
	});

it("brings all of an issue whose agent pushed some of it by itself, and committed the rest later", async () => {
	github.addIssue();
	const commit = (file: string) =>
		`echo ${file} > ${file} && git add . && git -c user.name=Dana -c user.email=dana@acme.example commit -qm wip`;
	const command = `${commit("a.txt")} && ${commit("b.txt")} && git push -q origin HEAD && ${commit("c.txt")}`;
	const words = { title: "Add a gift card", text: "As asked for.", others: "Not looked: one more item." };
	const made = await world.factory([
		{ tool: "bash", input: { command } },
		{ tool: "souliane__factory__code__pull_request", input: words },
		"Done.",
	]);
	factory = made;
	await world.only(made, "code");
	await world.board(made, "that it is built", ([row]) => row?.state === "built");
	const report = {
		verdict: "pass",
		summary: "Adds it.",
		findings: [],
		asked: [{ what: "An item", done: true, how: "its files are there" }],
		no_proof: "Only texts were added.",
	};
	const model = await world.model([{ tool: "souliane__factory__review__report", input: report }, "Reviewed."]);
	await world.with(made, (held, ctx) => held.changeSettings!({ model }, ctx));
	await world.only(made, "review");
	await world.board(made, "that it passed", ([row]) => row?.state === "ready");
	// Meanwhile somebody merged something else.
	pushBranch(work, "main", "# A new shop\n");
	await world.only(made, "ship");
	await world.board(made, "that it is out", ([row]) => row?.state === "proposed");
	assert.equal(pullOf(12).headRefName, BRANCH);
	const files = git(github.origin, "ls-tree", "--name-only", BRANCH).split("\n");
	assert.deepEqual(files, ["README.md", "a.txt", "b.txt", "c.txt"]);
});

it("takes two finished issues of a private repository to GitHub in one pull request, a commit each", async () => {
	github.addIssue();
	github.addIssue({ number: 8, title: "Round the total" });
	const command =
		'git branch --show-current > "$(git branch --show-current | tr / -).txt" && git add . && ' +
		"git -c user.name=Dana -c user.email=dana@acme.example commit -qm wip && " +
		// One of them leaves something that it didn't commit.
		"case $(git branch --show-current) in */8-*) echo half > half.txt ;; esac";
	const words = { title: "Add one more kind of item", text: "As asked for.", others: "Not looked: one more item." };
	const made = await world.factory([
		{ tool: "bash", input: { command } },
		{ tool: "souliane__factory__code__pull_request", input: words },
		"Done.",
	]);
	factory = made;
	await world.only(made, "code");
	await world.board(made, "both built", (rows) => rows.filter(({ state }) => state === "built").length === 2);
	const report = {
		verdict: "pass",
		summary: "Adds it.",
		findings: [],
		asked: [{ what: "An item", done: true, how: "its file is there" }],
		no_proof: "Only a text was added.",
	};
	const model = await world.model([{ tool: "souliane__factory__review__report", input: report }, "Reviewed."]);
	await world.with(made, (held, ctx) => held.changeSettings!({ model }, ctx));
	await world.only(made, "review");
	await world.board(made, "both read", (rows) => rows.filter(({ state }) => state === "ready").length === 2);
	assert.equal(github.pulls.size, 0);

	await world.only(made, "ship");
	await world.board(made, "both out", (rows) => rows.filter(({ state }) => state === "proposed").length === 2);
	const [[number, pull] = [0, pullOf(12)], ...others] = [...github.pulls];
	assert.deepEqual([others, pull.title], [[], `${words.title} (and 1 more)`]);
	const brought = git(github.origin, "log", "--format=%s", "--name-only", `main..${pull.headRefName}`);
	assert.deepEqual(brought.split("\n").filter(Boolean).toSorted(), [
		words.title,
		words.title,
		"factory-7-add-a-gift-card.txt",
		"factory-8-round-the-total.txt",
	]);
	const folders = git(github.clone, "worktree", "list", "--porcelain");
	assert.doesNotMatch(folders, /work-factory-7/, "its own folder is done with");
	const [, left = ""] = /^worktree (.*work-factory-8.*)$/m.exec(folders) ?? [];
	assert.equal(readFileSync(join(left, "half.txt"), "utf8"), "half\n", "what nobody committed stays");

	pull.headRefOid = git(github.origin, "rev-parse", pull.headRefName);
	git(github.origin, "update-ref", `refs/pull/${number}/head`, pull.headRefOid);
	github.setChecks(pull, "SUCCESS");
	await world.ran(made, "ship");
	const [card] = await world.cards(1);
	await world.settle(card!.request, (card!.input as { choices: string[] }).choices[0]);
	await world.board(made, "the merge", (rows) => rows.filter(({ state }) => state === "merged").length === 3);
	const merge = github.writes.find(({ path }) => String(path).endsWith("/merge"));
	assert.deepEqual([merge?.merge_method, merge?.sha], ["merge", pull.headRefOid]);
});

const LOOK = { tool: "souliane__factory__stranger_review__look", input: {} } as const;
const verdict = (report: JsonObject): Step => ({ tool: "souliane__factory__stranger_review__report", input: report });
const READ_ONLY = {
	verdict: "pass",
	summary: "Read only, nothing was run.",
	findings: [],
	asked: [{ what: "A gift card", done: true, how: "README.md, line 1" }],
};

/** Has a stranger's pull request reviewed, after a yes; answers what its agent was told at each call. */
async function reviewed(head: string, steps: readonly Step[]): Promise<readonly string[]> {
	git(github.origin, "update-ref", "refs/pull/12/head", head);
	github.addPull({
		...by(OUTSIDER, "Adds a gift card."),
		headRefOid: head,
		headRefName: "theirs",
		isCrossRepository: true,
		headRepositoryOwner: { login: OUTSIDER },
	});
	const made = await world.factory([...steps, "Reviewed."]);
	factory = made;
	await world.only(made, "review");
	const [card] = await world.cards(1);
	assert.equal(await world.made(), 0, "nobody reads it before the yes");
	await world.settle(card!.request, (card!.input as { choices: string[] }).choices[0]);
	const [line] = await world.board(made, "its review on GitHub", () => pullOf(12).own.nodes.length === 1);
	return resultsOf(
		await world.transcript(line!.review!, "every call", (now) => resultsOf(now).length >= steps.length),
	);
}

it("reviews a stranger's pull request once the whole of it was read, and never merges it", async () => {
	const head = pushBranch(work, "theirs", "Gift cards for everybody");
	const [early, seen] = await reviewed(head, [verdict(READ_ONLY), LOOK, verdict(READ_ONLY)]);
	assert.match(early!, /you haven't read the whole change/);
	assert.match(seen!, /-# Shop.*\+Gift cards for everybody/);
	assert.match(pullOf(12).own.nodes[0]!.body, /nothing was run/);

	await world.only(factory!, "ship");
	await world.ran(factory!, "ship");
	assert.equal(pullOf(12).ended, null);
});

it("shows the agent all of a stranger's long change before it may pass", async () => {
	const line = "// a harmless line of some length, again and again\n";
	const text = `${line.repeat(2000)}const a = "\0";\nIN-THE-MIDDLE();\n${line.repeat(1000)}AT-THE-END();\n`;
	writeFileSync(join(work, "cart.js"), text);
	git(work, "add", ".");
	const head = pushBranch(work, "theirs", "Gift cards for everybody");
	const looks = await looksThrough(`${git(work, "diff", "origin/main...HEAD")}\n`);
	assert.ok(looks.length > 3);

	const [last] = looks.slice(-1);
	const said = await reviewed(head, [...looks.slice(0, -1), verdict(READ_ONLY), last!, verdict(READ_ONLY)]);
	assert.match(said.at(-3)!, /you haven't read the whole change/);
	const seen = said.join("\n");
	for (const mark of ["IN-THE-MIDDLE", "AT-THE-END", "+Gift cards for everybody"])
		assert.ok(seen.includes(mark), mark);
	assert.equal(seen.split("a harmless line").length - 1, 3000);
	assert.equal(pullOf(12).own.nodes.length, 1);
});

/** The calls that show `change` from its beginning to its end. */
async function looksThrough(change: string): Promise<readonly Step[]> {
	const file = join(github.folder, "expected.diff");
	writeFileSync(file, change);
	const env = new NodeExecutionEnv({ cwd: github.folder });
	const looks: Step[] = [];
	for (let from: Look["from"] | null; from !== null; ) {
		looks.push(from === undefined ? LOOK : { ...LOOK, input: { from } });
		const asked = from === undefined ? {} : { from };
		from = (await lookAt(env, { folder: work, diff: file }, asked, BACKGROUND_CONTEXT)).next;
	}
	return looks;
}

it("lets no stranger's pull request pass with a file in it that nobody could read", async () => {
	writeFileSync(join(work, "logo.png"), Buffer.from([137, 80, 0, 1]));
	git(work, "add", ".");
	const head = pushBranch(work, "theirs", "Gift cards for everybody");
	const finding = { text: "Nobody read logo.png, which is no text: a person has to look at it.", blocking: true };
	const [, refused] = await reviewed(head, [
		LOOK,
		verdict(READ_ONLY),
		verdict({ ...READ_ONLY, verdict: "changes", findings: [finding] }),
	]);
	assert.match(refused!, /nobody could read these files, since they are no text \([^)]*logo\.png/);
	assert.match(pullOf(12).own.nodes[0]!.body, /a person has to look at it/);
});

function pullOf(number: number) {
	const pull = github.pulls.get(number);
	assert.ok(pull !== undefined);
	return pull;
}

/** A gate on main that the setup calls. */
function bringGate(gate: string): void {
	mkdirSync(join(work, ".factory"), { recursive: true });
	writeFileSync(join(work, ".factory", "setup"), "#!/bin/sh\nsh gate.sh\n");
	chmodSync(join(work, ".factory", "setup"), 0o755);
	writeFileSync(join(work, "gate.sh"), gate);
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "The gate");
	git(work, "push", "--quiet", "origin", "HEAD:main");
}

/** An issue whose session waits, since the gate that the setup calls is broken; answers the card about it. */
async function waitingForItsSetup() {
	bringGate("echo 'The gate is not installed.' >&2; exit 1\n");
	setsUp = true;
	github.addIssue();
	const made = await world.factory(["Done."]);
	factory = made;
	await world.only(made, "code");
	await world.board(made, "its wait for the setup", ([row]) => row?.waits === "setup");
	const [card] = await world.cards(1);
	return { made, card: card!, repair: () => bringGate("exit 0\n") };
}

const begins = (made: FactoryId) =>
	world.board(made, "its session", (rows) =>
		rows.some(({ key, building }) => key === "acme/shop#7" && building !== null),
	);

it("starts what waited for its setup, once that was repaired on main and somebody says Try again", async () => {
	const { made, card, repair } = await waitingForItsSetup();
	repair();
	await world.settle(card.request, "Try again");
	await begins(made);
	await world.cards(0);
});

it("starts it, too, once the ticket is over by which an agent was to repair it", async () => {
	const { made, card, repair } = await waitingForItsSetup();
	await world.settle(card.request, "Let an agent repair it");
	const [ticket] = await world.with(made, async (held, ctx) => {
		const { rows } = await until(held.tickets!, (now) => now.rows.length > 0, ctx);
		return rows;
	});
	repair();
	await world.with(made, (held, ctx) => held.closeTicket!({ ticket: ticket!.ticket }, ctx));
	const rows = await begins(made);
	assert.ok(rows.every(({ waits }) => waits !== "setup"));
});

it("has an old pull request merge what repaired the setup on main, and only then reviews it", async () => {
	bringGate("exit 1\n");
	setsUp = true;
	const number = 12;
	const shows = (head: string) => {
		git(github.origin, "update-ref", `refs/pull/${number}/head`, head);
		const pull = github.pulls.get(number)!;
		pull.headRefOid = head;
		github.setChecks(pull, "SUCCESS");
	};
	const old = pushBranch(work, BRANCH, "A gift card");
	github.addPull({ number, headRefName: BRANCH, headRefOid: old });
	shows(old);
	git(work, "checkout", "--quiet", "main");
	bringGate("exit 0\n");

	const merge =
		"git fetch -q origin && git -c user.name=Dana -c user.email=dana@acme.example merge -q origin/main && git push -q origin HEAD";
	const report = { answers: [], description: null };
	const made = await world.factory([
		{ tool: "bash", input: { command: merge } },
		{ tool: "souliane__factory__ship__answers", input: report },
		"Merged.",
	]);
	factory = made;
	await world.only(made, "review");
	const [held] = await world.board(made, "its repair", ([row]) => row?.state === "findings");
	assert.match(held!.note, /^Its setup fails, though not on the branch it goes to/);
	assert.deepEqual([held!.review, await world.made()], [null, 0]);

	await world.with(made, (own, ctx) => own.switchLoop!({ loop: "ship", on: true }, ctx));
	await comes("its new commit", () => git(github.origin, "rev-parse", BRANCH) !== old);
	shows(git(github.origin, "rev-parse", BRANCH));
	await world.board(made, "the end of its repair", ([each]) => each?.state === "found");
	await world.with(made, (own, ctx) => own.runNow!({ loop: "review" }, ctx));
	const [row] = await world.board(made, "its review", ([each]) => each?.review !== null && each !== undefined);
	assert.equal(row!.state, "reviewing");
	assert.equal(git(github.origin, "merge-base", "--is-ancestor", "main", BRANCH), "", "it has main as it is now");
	await world.cards(0);
});
