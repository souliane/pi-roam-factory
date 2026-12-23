// What a factory proposes to the repository with its code, and what it leaves alone there.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { loopsHere } from "../code-loops.ts";
import { answer, CODE, factory, follow, look, source, theCard, there, withFactory, world } from "./code-kit.ts";

withFactory();

describe("the way back to the repository", () => {
	it("goes back as a pull request: everything at first, later what was changed here only", async () => {
		world.engine.code = { head: "empty", files: [] };
		await follow(CODE);
		await source("the empty repository", (now) => now.commit?.head === "empty");
		const propose = async (count: number) => {
			await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
			await source("the proposal", (now) => now.proposed?.endsWith(`/pull/${count}`) === true);
			return world.engine.proposals[count - 1]!;
		};
		const first = await propose(1);
		assert.equal(first.title, "Write down the factory as it is");
		assert.deepEqual(
			first.files.map(({ path }) => path),
			["factory.json"],
		);
		there(JSON.parse(first.files[0]!.text));
		world.engine.over = true;
		await look();
		await source("the merged pull request", (now) => now.proposed === null);
		world.engine.over = false;
		await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 4 }, ctx));
		await world.with(factory, (held, ctx) => held.changeLoop!({ loop: "code", instruction: "Build it." }, ctx));
		const later = await propose(2);
		assert.equal(
			later.body.replace(/\d+ lines/, "some lines"),
			"Changed in the factory's settings:\n\n- Agents at once: 4\n- Coding: Instruction: some lines changed",
		);
		assert.deepEqual(
			later.files.map(({ path }) => path),
			["factory.json", "loops/coding.md"],
		);
		assert.match(later.files[0]?.text ?? "", /"agents": 4/);
	});

	it("asks again about what could not be made, and never proposes the opposite", async () => {
		await world.factory([], ["acme/shop"]);
		there({ settings: { agents: 5 }, repositories: ["acme/shop"] });
		await follow(CODE);
		const card = await theCard();
		await answer(card.request, card.keys);
		const { took, failure, owed } = await source("the answer", (now) => now.took.length > 0);
		assert.deepEqual([took, owed], [["Agents at once: 5"], ["repositories.acme/shop"]]);
		assert.match(failure?.text ?? "", /New repository: acme\/shop could not be taken over: .*asked again/);
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("nothing to propose", (now) => now.failure?.text === "Nothing was changed here only.");
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		assert.deepEqual((await theCard()).keys, ["repositories.acme/shop"]);
	});

	it("proposes nothing over a file it can't read whole", async () => {
		const wrong = { settings: { agents: 3, tries: 99 } };
		const newer = JSON.stringify({ format: "souliane.factory", version: 2 });
		there(wrong);
		await follow(CODE);
		await source("the wrong file", (now) => now.problems.length > 0);
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the refusal", (now) => now.failure?.text.includes("line 6, settings.tries") === true);
		world.engine.code = { head: "newer", files: [{ path: "factory.json", text: newer }] };
		await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
		const { problems } = await source("the newer file", (now) => now.commit?.head === "newer");
		assert.match(problems.join(), /newer/);
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the other refusal", (now) => now.failure?.text.includes("newer") === true);
		assert.deepEqual(world.engine.proposals, []);
	});

	it("leaves alone what other texts a repository without factory.json has", async () => {
		const drum = { path: "loops/drum.md", text: "Boom." };
		world.engine.code = { head: "drums", files: [drum] };
		await follow(CODE);
		await source("the look", (now) => now.commit?.head === "drums");
		await world.with(factory, (held, ctx) => held.changeLoop!({ loop: "code", instruction: "My way." }, ctx));
		world.engine.code = { head: "drums", files: [drum, { path: "loops/coding.md", text: "Code of drums." }] };
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the refusal", (now) => now.failure?.text.includes("loops/coding.md") === true);
		assert.equal(world.engine.proposals.length, 0);
		world.engine.code = { head: "drums", files: [drum] };
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the proposal", (now) => now.proposed !== null);
		assert.deepEqual(world.engine.proposals[0]?.gone, []);
	});

	it("gets no private repository's name where everybody reads it", async () => {
		await world.with(factory, (held, ctx) => held.addRepository!({ repository: "acme/secret" }, ctx));
		there({ settings: { agents: 2 }, repositories: [] });
		world.engine.codeIsPublic = true;
		await follow(CODE);
		await answer((await theCard()).request, []);
		await source("the answer", (now) => now.asking === 0 && now.isPublic);
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("nothing to propose", (now) => now.failure?.text === "Nothing was changed here only.");
		await world.with(factory, (held, ctx) =>
			held.changeLoop!({ loop: "code", instruction: "As in acme/secret." }, ctx),
		);
		await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 4 }, ctx));
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the proposal", (now) => now.proposed !== null);
		const [proposal] = world.engine.proposals;
		assert.ok(!JSON.stringify([proposal?.files, proposal?.body]).includes("acme/secret"));
		assert.deepEqual(proposal?.privateWords, ["acme/secret"]);
	});

	it("changes what is there already, takes away what is gone, and proposes both the other way round", async (t) => {
		await world.with(factory, async (held, ctx) => {
			await held.addRepository!({ repository: "acme/old" }, ctx);
			const beside = await loopsHere(world.pi, ctx);
			const every = { kind: "every", minutes: 60 } as const;
			await beside.hands!.add({ name: "Press", when: every, instruction: "Read." }, ctx);
			for (const name of ["Gone", "Twin", "Twin"])
				await (await loopsHere(world.pi, ctx)).hands!.add({ name, when: every, instruction: "Look." }, ctx);
		});
		const days = { kind: "days", days: ["mon"], at: "07:00", zone: "Europe/Vienna" };
		there(
			{
				settings: { keepDays: 0, merge: "by-itself", privateWords: ["Initech"] },
				steps: { default: { minutes: 120 }, review: { minutes: 60, thinking: "max" } },
				loops: { ship: { everyMinutes: 30 } },
				ownLoops: ["Press", "Twin"].map((name) => ({ name, when: days, text: "loops/press.md" })),
				repositories: ["acme/shop"],
			},
			[{ path: "loops/press.md", text: "Read less.\n" }],
		);
		await follow(CODE);
		const card = await theCard();
		await answer(card.request, card.keys);
		const { took, cannot, failure } = await source("the answer", (now) => now.took.length > 0);
		assert.equal(failure, null);
		t.assert.snapshot({ took, cannot });
		await world.with(factory, async (held, ctx) => {
			const { loops } = await loopsHere(world.pi, ctx);
			assert.deepEqual(
				loops.map(({ name, when, instruction }) => [name, when.kind, instruction]),
				[
					["Press", "days", "Read less."],
					["Twin", "every", "Look."],
					["Twin", "every", "Look."],
				],
			);
			const repositories = await until(held.repositories!, () => true, ctx);
			assert.deepEqual(
				repositories.map(({ repository }) => repository),
				["acme/shop"],
			);
			const { hands, loops: now } = await loopsHere(world.pi, ctx);
			const press = now.find(({ name }) => name === "Press")!.loop;
			await hands!.change(press, { instruction: "Read more." }, ctx);
			await held.changeStep!({ step: "review", minutes: 30 }, ctx);
			await held.removeRepository!({ repository: "acme/shop" }, ctx);
		});
		await world.with(factory, (held, ctx) => held.proposeCode!(ctx));
		await source("the proposal", (now) => now.proposed !== null);
		t.assert.snapshot(world.engine.proposals[0]!.body);
	});
});
