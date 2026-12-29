// How fast work moves and what that costs, on a clock of its own: the time in which nobody works and nothing is missing on
// the way of an issue to its merge, and the questions to GitHub in an hour with ten repositories.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { glance } from "../engine/glance.ts";
import { goesOn } from "../engine/next.ts";
import { type Action, type CardAnswer, type Loop, loopOf, type Run, type Start } from "../engine/shapes.ts";
import { OurShop } from "./engine/our-shop.ts";
import { checkNamed, contextsOf, type PlayedCheck, suites } from "./engine/played-checks.ts";
import type { PlayedPull } from "./engine/played-github.ts";
import { CHANGES, kinds, PASS, Shop } from "./engine/shop.ts";
import { MINUTE, PlayedStore, type Row } from "./played-store.ts";

const ON_GITHUB = { repositories: ["acme/shop"], label: "factory" };

const TAKES: Readonly<Record<Start["task"], number>> = {
	code: 10 * MINUTE,
	review: 5 * MINUTE,
	second: 5 * MINUTE,
	ship: 8 * MINUTE,
};

/** acme/shop with its agents, its checks and the person who answers. */
class Day {
	readonly shop: OurShop;
	readonly store: PlayedStore;
	/** Who of those that work or are waited for is busy now. */
	agents = 0;
	cards = 0;
	checks = 0;
	#runs: Run[] = [];
	#answers: CardAnswer[] = [];
	#reviews = 0;

	constructor(t: TestContext) {
		this.shop = new OurShop(t);
		this.store = new PlayedStore(["acme/shop"], {
			glance: async () => (await glance(this.shop.run, ON_GITHUB)).seen,
			look: (row) => this.#look(row),
		});
	}

	get pull(): PlayedPull | undefined {
		return [...this.shop.pulls.values()][0];
	}

	async #look({ loop }: Row) {
		const runs = this.#runs.filter(({ task }) => loopOf(task) === loop);
		const answers = this.#answers.filter((each) => loop === "ship" && each.card === "merge");
		this.#runs = this.#runs.filter((run) => !runs.includes(run));
		this.#answers = this.#answers.filter((answer) => !answers.includes(answer));
		const before = (await glance(this.shop.run, ON_GITHUB)).seen.get("acme/shop")![loop];
		const opened = this.shop.pulls.size;
		const output = await this.shop.tick(loop, { runs, answers });
		if (this.shop.pulls.size > opened) this.#runChecks();
		for (const action of output.actions) this.#do(action);
		return { before, goes: goesOn(loop, output, runs.length), pace: output };
	}

	/** Checks take five minutes, and are done right after a glance, the worst moment there is. */
	#runChecks(): void {
		this.checks += 1;
		this.shop.setChecks(this.pull!, "PENDING");
		this.store.in(5 * MINUTE, () =>
			this.store.in(this.store.justAfterAGlance, () => {
				this.checks -= 1;
				this.shop.setChecks(this.pull!, "SUCCESS");
			}),
		);
	}

	#do(action: Action): void {
		if (action.type === "start") {
			this.agents += 1;
			this.store.in(TAKES[action.task], () => this.#end(action));
		} else if (action.type === "ask") {
			this.cards += 1;
			this.store.in(20 * MINUTE, () => {
				this.cards -= 1;
				this.#answers.push({ key: action.key, card: action.card, answer: action.choices[0]! });
				this.store.tell("acme/shop", "ship");
			});
		}
	}

	#end({ key, task, head }: Start): void {
		this.agents -= 1;
		this.#runs.push({ key, task, head, ended: "finished", report: this.#workOf(task) } as Run);
		this.store.tell("acme/shop", loopOf(task));
	}

	/** What the agent leaves: a commit, a review that finds something once, a repair. */
	#workOf(task: Start["task"]): unknown {
		if (task === "code") {
			return { kind: "pull request", title: "Sell gift cards", text: "A card is a product." };
		}
		if (task === "ship") {
			// Before its pull request is open it is repaired here.
			this.shop.written = "two";
			return { answers: [{ thread: "here-1", text: "It counts them now." }] };
		}
		this.#reviews += 1;
		return this.#reviews === 1 ? CHANGES : PASS;
	}
}

describe("a played day", () => {
	it("takes an issue to its merge, and nobody works while nothing is missing for under a minute in all", async (t) => {
		const day = new Day(t);
		const { store, shop } = day;
		let idle = 0;
		let isWished = false;
		store.in(MINUTE, () =>
			store.in(store.justAfterAGlance, () => {
				shop.addIssue();
				isWished = true;
			}),
		);
		for (let second = 0; second < 3 * 60 * 60 && day.pull?.ended !== "merged"; second++) {
			await store.second();
			if (isWished && day.agents + day.cards + day.checks === 0) idle += 1;
		}
		assert.equal(day.pull?.ended, "merged");
		assert.deepEqual([shop.item(7).state, shop.item(day.pull.number).state], ["merged", "merged"]);
		t.diagnostic(`idle for ${idle} seconds`);
		assert.ok(idle < 60, `idle for ${idle} seconds`);
	});
});

/** The shop, looked at by the store's own times; `cards`: the second in which each card was asked. */
function watched(shop: Shop) {
	const cards: number[] = [];
	let seconds = 0;
	const store = new PlayedStore(["acme/shop"], {
		glance: async () => (await glance(shop.run, ON_GITHUB)).seen,
		look: async ({ loop }) => {
			const before = (await glance(shop.run, ON_GITHUB)).seen.get("acme/shop")![loop];
			const output = await shop.tick(loop);
			if (kinds(output).includes("ask")) cards.push(seconds);
			return { before, goes: goesOn(loop, output, 0), pace: output };
		},
	});
	const pass = async (ms: number) => {
		for (let second = 0; second < ms / 1000; second++) {
			seconds += 1;
			await store.second();
		}
	};
	/** How many seconds go by after `change` until `isSeen`, at most five minutes. */
	const until = async (change: () => void, isSeen: () => boolean) => {
		// Right after a glance, the worst moment there is.
		store.in(store.justAfterAGlance, change);
		await pass(store.justAfterAGlance);
		const from = seconds;
		while (!isSeen() && seconds - from < 5 * 60) await pass(1000);
		return seconds - from;
	};
	return { cards, pass, until };
}

/** The head of the pull request with these checks, this sum of them, and these workflows. */
function withChecks(pull: PlayedPull, state: string, contexts: PlayedCheck[], ...workflows: string[]): void {
	const checkSuites = suites(...workflows.map((status) => ({ status, workflowRun: { databaseId: 5 } })));
	const commit = {
		oid: pull.headRefOid,
		statusCheckRollup: { state, contexts: contextsOf(...contexts) },
		checkSuites,
	};
	pull.commits = { nodes: [{ commit }] };
}

describe("a repository in which nothing is open", () => {
	it("has its next issue taken on as fast as any other", async (t) => {
		const shop = new Shop(t);
		const { pass, until } = watched(shop);
		await pass(20 * MINUTE);
		const took = await until(
			() => shop.addIssue(),
			() => shop.started.size > 0,
		);
		assert.ok(took <= 30, `taken on after ${took} seconds`);
	});
});

describe("checks that are done without a change of GitHub's sum", () => {
	it("are seen within a minute where a workflow ends after its last check", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		await shop.tick("review");
		await shop.finish("review", 12, PASS);
		const passed = [checkNamed("test", "SUCCESS")];
		withChecks(pull, "SUCCESS", passed, "IN_PROGRESS");
		const { cards, pass, until } = watched(shop);
		await pass(3 * MINUTE);
		assert.deepEqual(
			[cards.length, shop.item(12).note],
			[0, "The review passed. Not merged yet: its checks still run."],
		);

		const took = await until(
			() => withChecks(pull, "SUCCESS", passed, "COMPLETED"),
			() => cards.length > 0,
		);
		assert.ok(took <= 60, `seen after ${took} seconds`);
	});

	it("are seen within a minute where one was cancelled and another ran on", async (t) => {
		const shop = new Shop(t);
		const pull = shop.addPull();
		const cancelled = checkNamed("test", "CANCELLED", 5);
		withChecks(pull, "FAILURE", [cancelled, checkNamed("e2e", null)]);
		shop.rest["actions/runs/5"] = { status: "completed", run_attempt: 1 };
		shop.rest["actions/runs/5/rerun-failed-jobs"] = {};
		const { pass, until } = watched(shop);
		await pass(3 * MINUTE);
		assert.deepEqual(shop.writes, []);

		const took = await until(
			() => withChecks(pull, "FAILURE", [cancelled, checkNamed("e2e", "SUCCESS")]),
			() => shop.writes.length > 0,
		);
		assert.ok(took <= 60, `seen after ${took} seconds`);
	});
});

/** What GitHub charges for a question of GraphQL: a hundredth of the lists it asks for, rounded, and at least one. */
function pointsOf(args: readonly string[]): number {
	const question = args.join(" ");
	if (question.includes("query Glance")) {
		const repositories = args.filter((arg) => /^n\d+=/.test(arg)).length;
		return Math.max(1, Math.round((42 * repositories) / 100));
	}
	return question.includes("pullRequests(states: OPEN") ? 2 : 1;
}

type Spent = { graphql: number; rest: number };

function spentBy(shop: Shop, from = 0): Spent {
	const spent = { graphql: 0, rest: 0 };
	for (const { args } of shop.calls.slice(from))
		if (args[1] === "graphql") spent.graphql += pointsOf(args);
		else spent.rest += 1;
	return spent;
}

/** What one look of each loop costs with the glance before it, in a repository with all that makes it dear. */
async function costOfALook(t: TestContext): Promise<Readonly<Record<Loop, Spent>>> {
	const shop = new Shop(t);
	shop.addIssue();
	const pull = shop.addPull();
	shop.comment(pull, "kim", "Why?");
	const cost = async (loop: Loop) => {
		await shop.tick(loop);
		const from = shop.calls.length;
		await glance(shop.run, ON_GITHUB);
		await shop.tick(loop);
		return spentBy(shop, from);
	};
	return { code: await cost("code"), review: await cost("review"), ship: await cost("ship") };
}

const some = (count: number) => Array.from({ length: count }, (_, at) => `acme/r${at}`);
const TEN = some(10);

/**
 * An hour of `names`. `isQuiet`: nothing is open in them. `isBusy`: GitHub shows something new in each at every glance, and as many sessions end as
 * ten agents at once can bring to an end, each of them with work that moves on.
 */
async function hour(
	t: TestContext,
	{ names = TEN, isBusy = false, isQuiet = false }: { names?: readonly string[]; isBusy?: boolean; isQuiet?: boolean },
): Promise<Spent & { readonly looks: number }> {
	const cost = await costOfALook(t);
	const github = new Shop(t);
	const spent = { graphql: 0, rest: 0, looks: 0 };
	let shows = 0;
	const moved = new Set<string>();
	const store = new PlayedStore(names, {
		glance: async () => {
			shows += isBusy ? 1 : 0;
			const from = github.calls.length;
			await glance(github.run, { repositories: names, label: "factory" });
			spent.graphql += spentBy(github, from).graphql;
			return new Map(names.map((name) => [name, { code: shows, review: shows, ship: shows, unlabelled: 0 }]));
		},
		look: async ({ name, loop }) => {
			spent.graphql += cost[loop].graphql;
			spent.rest += cost[loop].rest;
			spent.looks += 1;
			const isHeard = moved.delete(`${name} ${loop}`);
			const loops = new Set<Loop>(isHeard ? ["review"] : []);
			return { before: shows, goes: { loops, inMs: 0 }, pace: { isQuiet } };
		},
	});
	for (let second = 0; second < 60 * 60; second++) {
		if (isBusy && second % 60 === 0) {
			const name = names[(second / 60) % names.length]!;
			moved.add(`${name} code`);
			store.tell(name, "code");
		}
		await store.second();
	}
	return spent;
}

/** Half of what a sign-in has in an hour, of each sort. */
const HALF = 2500;

describe("an hour with ten repositories", () => {
	for (const [what, isBusy] of [
		["quiet, but with open work", false],
		["busy", true],
	] as const)
		it(`costs no more than half of what a sign-in has, when they are ${what}`, async (t) => {
			const { graphql, rest, looks } = await hour(t, { isBusy });
			t.diagnostic(`${looks} looks, ${graphql} points of GraphQL, ${rest} questions by REST`);
			assert.ok(graphql <= HALF, `${graphql} points of GraphQL`);
			assert.ok(rest <= HALF, `${rest} questions by REST`);
			assert.ok(looks >= TEN.length * 3 * 3, "and every loop still looks by itself");
		});

	it("costs no more than half either with eighteen in which nothing is open, and each loop still looks once", async (t) => {
		const names = some(18);
		const { graphql, rest, looks } = await hour(t, { names, isQuiet: true });
		t.diagnostic(`${looks} looks, ${graphql} points of GraphQL, ${rest} questions by REST`);
		assert.ok(graphql <= HALF && rest <= HALF, `${graphql} points of GraphQL, ${rest} questions by REST`);
		assert.ok(looks >= names.length * 3, `${looks} looks`);
	});

	it("is one that counts what a look and a glance ask", async (t) => {
		const cost = await costOfALook(t);
		for (const { graphql, rest } of Object.values(cost)) assert.ok(graphql >= 5 && rest >= 1);
		const shop = new Shop(t);
		await glance(shop.run, { repositories: TEN, label: "factory" });
		assert.equal(spentBy(shop).graphql, 4);
	});
});

/**
 * How many looks start in an hour with ten repositories while GitHub says that little is left, and nothing is asked for.
 * `hasNews`: every glance shows something new. `waits`: one loop waits for checks whose end no glance shows.
 */
async function looksWithLittleLeft({ hasNews = false, waits = false }): Promise<number> {
	let shows = 0;
	let looks = 0;
	const store = new PlayedStore(TEN, {
		isLittle: true,
		glance: async () => {
			shows += hasNews ? 1 : 0;
			return new Map(TEN.map((name) => [name, { code: shows, review: shows, ship: shows, unlabelled: 0 }]));
		},
		look: async ({ name, loop }) => {
			looks += 1;
			const endsUnseen = waits && name === TEN[0] && loop === "ship";
			return { before: shows, goes: { loops: new Set<Loop>(), inMs: 0 }, pace: { endsUnseen } };
		},
	});
	for (let second = 0; second < 60 * 60; second++) await store.second();
	return looks;
}

describe("an hour with little left of GitHub's allowance", () => {
	for (const [what, change] of [
		["GitHub shows news everywhere", { hasNews: true }],
		["checks whose end no glance shows are waited for", { waits: true }],
	] as const)
		it(`has one look in three minutes at most that nobody asked for, when ${what}`, async () => {
			const looks = await looksWithLittleLeft(change);
			assert.ok(looks > 15 && looks <= 20, `${looks} looks`);
		});
});
