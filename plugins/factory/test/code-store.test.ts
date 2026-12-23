// A factory's code in a repository: what is asked, what the answers do, and when it is looked at.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT, type PluginName, until } from "@earendil-works/pi-roam/v1";
import { person, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { loopsHere } from "../code-loops.ts";
import { makeTaken } from "../code-run.ts";
import { BRANCH_PREFIX } from "../engine/things.ts";
import { Trouble } from "../engine/trouble.ts";
import {
	answer,
	CODE,
	cardWith,
	factory,
	follow,
	look,
	settings,
	source,
	theCard,
	there,
	withFactory,
	world,
} from "./code-kit.ts";

withFactory();

describe("a factory's code in a repository", () => {
	it("changes nothing before a person's yes, and then all of it, texts and loops too", async () => {
		await world.with(factory, (held, ctx) => held.changeSettings!({ tries: 4 }, ctx));
		there(
			{
				settings: { agents: 5 },
				loops: { review: { text: "loops/reviewing.md" } },
				ownLoops: [{ name: "Look back", when: { kind: "every", minutes: 60 }, text: "loops/look-back.md" }],
				repositories: ["acme/shop"],
				skillSets: [{ repository: "acme/skills", commit: "a".repeat(40) }],
				skillFits: [{ skill: "style", files: ["*.css"] }],
				steps: { review: { skills: ["style"] } },
			},
			[
				{ path: "loops/reviewing.md", text: "Review it.\n" },
				{ path: "loops/look-back.md", text: "Look back.\n" },
			],
		);
		await follow(CODE);
		const card = await theCard();
		assert.deepEqual(card.keys, [
			"settings.agents",
			"skillSets.acme/skills",
			"skillFits.style",
			"steps.review.skills",
			"loops.review.text",
			"ownLoops.Look back",
			"repositories.acme/shop",
		]);
		assert.equal((await settings()).agents, 2);
		await answer(card.request, card.keys);
		const { took, failure } = await source("what was taken", (now) => now.took.length > 0);
		assert.equal(failure, null);
		assert.deepEqual(
			took.map((line) => line.replace(/\d+ lines/, "some lines")),
			[
				"Agents at once: 5",
				"Set of skills acme/skills: aaaaaaa",
				"style: Has to be read where there is: *.css",
				"Reviewing: Skills: style",
				"Reviewing: Instruction: some lines changed",
				"New loop: Look back: Every 1 hour, off",
				"New repository: acme/shop",
			],
		);
		const { agents, tries } = await settings();
		assert.deepEqual([agents, tries], [5, 4]);
		await world.with(factory, async (held, ctx) => {
			const loops = await until(held.loops!, () => true, ctx);
			assert.equal(loops.find(({ loop }) => loop === "review")?.instruction, "Review it.");
			const [set] = await until(held.skillSets!, (sets) => sets.length > 0, ctx);
			assert.equal(set?.commit, "a".repeat(40));
			const { loops: own } = await loopsHere(world.pi, ctx);
			assert.deepEqual(
				own.map(({ name, on }) => [name, on]),
				[["Look back", false]],
			);
		});
	});

	it("takes no set at a commit that isn't its own, and says why", async () => {
		const commit = "b".repeat(40);
		world.engine.notItsOwn = commit;
		there({ skillSets: [{ repository: "acme/skills", commit }] });
		await follow(CODE);
		const card = await theCard();
		await answer(card.request, card.keys);
		const { failure, took } = await source("why not", (now) => now.failure !== null);
		assert.match(failure?.text ?? "", /Set of skills acme\/skills.*It isn't on the default branch/);
		assert.deepEqual(took, []);
		assert.deepEqual(await world.with(factory, (held, ctx) => until(held.skillSets!, () => true, ctx)), []);
	});

	it("asks on one card, takes what was chosen, and asks about the rest only when it changes there again", async () => {
		there({ settings: { agents: 3, label: "robot" } });
		await follow(CODE);
		await theCard();
		there({ settings: { agents: 6, label: "robot" } });
		await look();
		const card = await cardWith((now) => now.changes.some((change) => change.includes('"to":6')));
		assert.deepEqual(card.keys, ["settings.agents", "settings.label"]);
		await answer(card.request, ["settings.agents"]);
		await source("the answer", ({ took }) => took.length === 1);
		assert.deepEqual([(await settings()).agents, (await settings()).label], [6, "factory"]);

		there({ settings: { agents: 6, label: "robot", tries: 3 } });
		await look();
		assert.deepEqual((await theCard()).keys, ["settings.tries"]);
		there({ settings: { agents: 6, label: "machine" } });
		await look();
		assert.deepEqual((await cardWith(({ keys }) => keys.includes("settings.label"))).keys, ["settings.label"]);
	});

	it("changes nothing by a wrong file and names it with the line; a failed look says why", async () => {
		there({ settings: { agents: 50, tries: 3 } });
		await follow(CODE);
		const { problems } = await source("the wrong file", (now) => now.problems.length > 0);
		assert.deepEqual(problems, ["factory.json, line 5, settings.agents: write a whole number from 1 to 10."]);
		assert.equal((await settings()).tries, 2);
		world.engine.code = new Trouble("GitHub did not answer.", { retry: true });
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		const { failure } = await source("the failure", (now) => now.failure !== null);
		assert.equal(failure?.text, "GitHub did not answer.");
	});

	it("tells when who follows it may no longer change the factory, and then asks who chooses it again", async () => {
		const bob = await person(world.server, { name: "Bob", in: [world.pi] }, BACKGROUND_CONTEXT);
		there({ settings: { agents: 5 } });
		await world.as(async (ctx) => (await world.hold(factory, ctx)).followCode!({ repository: CODE }, ctx), bob);
		await source("the question", (now) => now.asking === 1);
		const things = await thingsStore(world.server.host, BACKGROUND_CONTEXT);
		const by = { kind: "manual" } as const;
		const party = { kind: "person", person: bob.person } as const;
		const testing = { kind: "plugin", plugin: "souliane.factory" as PluginName } as const;
		await things.setRole({ workspace: world.pi, party, role: "viewer", source: by, by: testing }, BACKGROUND_CONTEXT);
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		const { failure } = await source("the refusal", (now) => now.failure !== null);
		assert.match(failure?.text ?? "", /may no longer change the factory: choose the repository again/);
		// The card was Bob's. Who chooses the repository again is asked in his place.
		await follow(CODE);
		assert.deepEqual((await theCard()).keys, ["settings.agents"]);
	});

	it("ends an answer nobody can act on, and keeps what it was about", async () => {
		const reach = {
			host: () => {
				throw new Error("Bob is gone.");
			},
		};
		const change = { kind: "setting", name: "agents", from: 2, to: 5 } as const;
		assert.deepEqual(await makeTaken(reach as never, {} as never, [change], {} as never), {
			took: [],
			problems: ["Bob is gone."],
			failed: ["settings.agents"],
		});
	});

	it("takes its question back once factory.json is gone", async () => {
		there({ settings: { agents: 5 } });
		await follow(CODE);
		await theCard();
		world.engine.code = { head: "gone", files: [] };
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		const { asking } = await source("the look", (now) => now.commit?.head === "gone");
		await world.cards(0);
		assert.equal(asking, 0);
		assert.equal((await settings()).agents, 2);
	});

	it("looks anew for whoever chooses the same repository again during a look", async () => {
		there({ settings: { agents: 5 } });
		let goOn = () => {};
		world.engine.codeWaits = new Promise((resolve) => {
			goOn = resolve;
		});
		await follow(CODE);
		for (let waits = 0; world.engine.looks < 1 && waits < 100; waits += 1) await pause(100);
		await follow(CODE);
		for (let waits = 0; world.engine.looks < 2 && waits < 50; waits += 1) await pause(100);
		goOn();
		await source("the look", (now) => now.commit !== null);
		assert.equal(world.engine.looks, 2);
	});

	it("leaves out a model that isn't offered here, and compares anew at each look", async () => {
		there({ settings: { agents: 5, model: { provider: "p1", model: "clever-1", thinking: "high" } } });
		await follow(CODE);
		assert.deepEqual((await theCard()).keys, ["settings.agents"]);
		const { cannot, asking } = await source("the look", (now) => now.cannot.length > 0);
		assert.equal(asking, 1);
		assert.match(cannot.join(), /clever-1/);
		await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 4 }, ctx));
		await look();
		const card = await cardWith(({ changes }) => changes.some((change) => change.includes('"from":4')));
		await answer(card.request, []);
		await source("the answer", (now) => now.asking === 0);
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the proposal", (now) => now.proposed !== null);
		assert.match(world.engine.proposals[0]!.body, /^Changed in the factory's settings:\n\n- Agents at once: 4$/);
		assert.match(world.engine.proposals[0]!.files[0]!.text, /clever-1/);
		assert.ok(!`${world.engine.proposals[0]!.branch}/`.startsWith(BRANCH_PREFIX));
	});

	it("doesn't ask about a loop that can't run for want of a model", async () => {
		const loop = (name: string, on: boolean) => ({
			name,
			on,
			when: { kind: "every", minutes: 60 },
			text: "loops/look.md",
		});
		there({ ownLoops: [loop("Asleep", false), loop("Awake", true)] }, [{ path: "loops/look.md", text: "Look.\n" }]);
		await follow(CODE);
		const card = await theCard();
		assert.deepEqual(card.keys, ["ownLoops.Asleep"]);
		await answer(card.request, card.keys);
		const { failure, cannot } = await source("the answer", (now) => now.took.length > 0);
		assert.equal(failure, null);
		assert.deepEqual(cannot, [
			"New loop: Awake: it can't be switched on without a model. Choose one for it, or for new sessions in Pi.",
		]);
	});

	it("keeps apart what was under way for another repository, and looks again when asked during a look", async () => {
		there({ settings: {} });
		await follow(CODE);
		await source("the first look", (now) => now.commit !== null);
		await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 4 }, ctx));
		there({ settings: { agents: 2 } });
		await look();
		let goOn = () => {};
		world.engine.codeWaits = new Promise((resolve) => {
			goOn = resolve;
		});
		const before = world.engine.looks;
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await follow("acme/other");
		const looking = () => world.with(factory, (held, ctx) => until(held.code!, (now) => now?.looking === true, ctx));
		await looking();
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		goOn();
		for (let waits = 0; world.engine.looks < before + 3 && waits < 100; waits += 1) await pause(100);
		assert.equal(world.engine.looks, before + 3);
		const { repository, proposed } = await source("the new one", (now) => now.commit !== null);
		assert.deepEqual([repository, proposed], ["acme/other", null]);
	});

	it("takes a question back that is dropped before its card is there", async () => {
		for (let round = 0; round < 3; round += 1) {
			there({ settings: { agents: 6 } });
			await follow(CODE);
			await source("the question", (now) => now.asking === 1);
			await follow(null);
		}
		await pause(1000);
		await world.cards(0);
		assert.equal((await settings()).agents, 2);
	});

	it("is followed no more, and its question goes", async () => {
		there({ settings: { agents: 6 } });
		await follow(CODE);
		await world.cards(1);
		await follow(null);
		await world.cards(0);
		assert.equal(await world.with(factory, (held, ctx) => until(held.code!, () => true, ctx)), null);
	});

	it("is named to the engine, which merges nothing there by itself", async () => {
		there({ settings: {} });
		await follow(CODE);
		await source("the first look", (now) => now.commit !== null);
		await world.with(factory, async (held, ctx) => {
			await held.changeSettings!({ merge: "by-itself" }, ctx);
			await held.addRepository!({ repository: "acme/Factory" }, ctx);
			await held.addRepository!({ repository: "acme/shop" }, ctx);
		});
		const ranIn = (repository: string) =>
			world.run(factory, "ship", `a run in ${repository}`, ({ lastRunAt }) => lastRunAt !== null, repository);
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "ship" }, ctx));
		await ranIn("acme/Factory");
		await ranIn("acme/shop");
		const told = world.asked().filter(({ input }) => input.settings.merge === "by-itself");
		assert.ok(told.length >= 2);
		assert.deepEqual([...new Set(told.map(({ input }) => input.settings.settingsIn))], ["acme/factory"]);
	});
});
