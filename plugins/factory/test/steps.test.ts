// The steps of a factory: what holds for one, what a change writes where, and on a real server that a change is there,
// goes with the factory, and is nobody's who may only look. And a piece of work's history, for who may see the factory.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, epochOf, type SessionId, until } from "@earendil-works/pi-roam/v1";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import { takenStep } from "../rows.ts";
import { StepHistory } from "../step-history.ts";
import { stepsOf } from "../step-members.ts";
import { unset } from "../step-store.ts";
import { inEffect, type SkillName, STEPS } from "../steps.ts";
import { World } from "./kit.ts";
import { THING } from "./rows.ts";
import { SETTINGS } from "./sample.ts";

const SMALL = { provider: "p1" as ProviderId, model: "small" as ModelId };
const LARGE = { provider: "p1" as ProviderId, model: "large" as ModelId };

describe("what holds for a step", () => {
	const settings = { ...SETTINGS, model: { ...SMALL, thinking: "low" as const }, tries: 3 };

	it("is its own, else the default's, else the shipped one", () => {
		const skills = ["ac-python" as SkillName];
		const steps = stepsOf(
			[
				{ ...unset("default"), minutes: 60, skills },
				{ ...unset("review"), model: LARGE, thinking: "high", tries: 1 },
				{ ...unset("ship"), minutes: 30, skills: [] },
			],
			settings,
		);
		assert.deepEqual(inEffect(steps, "code"), {
			model: { ...SMALL, thinking: "low" },
			minutes: 60,
			tries: 3,
			skills,
		});
		assert.deepEqual(inEffect(steps, "review"), {
			model: { ...LARGE, thinking: "high" },
			minutes: 60,
			tries: 1,
			skills,
		});
		assert.deepEqual(inEffect(steps, "ship"), {
			model: { ...SMALL, thinking: "low" },
			minutes: 30,
			tries: 3,
			skills: [],
		});
		assert.deepEqual(inEffect(stepsOf([], SETTINGS), "check"), { model: null, minutes: 240, tries: 2, skills: [] });
	});

	it("is listed for every step, in one order", () => {
		assert.deepEqual(
			stepsOf([unset("ship")], settings).map(({ step }) => step),
			[...STEPS],
		);
	});
});

it("a reason that an earlier version stored as letters is shown as none", () => {
	const line = { factory: THING, name: "acme/shop", key: "acme/shop#12", at: epochOf(1), order: 0, note: "" };
	const step = {
		...line,
		from: "found",
		to: "reviewing",
		when: "Reviewing is due",
		by: "factory",
		session: "",
	} as const;
	const shown = (only: string) => takenStep({ ...step, only, session: "" as SessionId }).only;
	assert.equal(shown("an agent may start"), "it needs no check and an agent may start", "it was called so before");
	assert.deepEqual([" eo", "_o", "the review passed", ""].map(shown), ["", "", "the review passed", ""]);
});

it("a loop is called as on every page, also in a history from before", () => {
	const line = {
		factory: THING,
		name: "acme/shop",
		key: "acme/shop#12",
		at: epochOf(1),
		order: 0,
		note: "",
		only: "",
	};
	const step = { ...line, from: "found", to: "reviewing", by: "factory", session: "" as SessionId } as const;
	const shown = ["the code loop is due", "the review loop is due", "the ship loop is due", "a person says yes"];
	assert.deepEqual(
		shown.map((when) => takenStep({ ...step, when }).when),
		["Coding is due", "Reviewing is due", "Shipping is due", "a person says yes"],
	);
});

describe("on a server", () => {
	let world: World;
	let factory: FactoryId;
	before(async () => {
		world = await World.open();
		factory = await world.factory(["Done."], []);
	});
	after(() => world?.close());

	it("a step is changed field by field, and the default's model and tries are the settings' own", async () => {
		await world.with(factory, async (held, ctx) => {
			await held.changeStep!({ step: "review", model: LARGE, minutes: 45 }, ctx);
			await held.changeStep!({ step: "review", minutes: null, tries: 1 }, ctx);
			await held.changeStep!({ step: "default", model: SMALL, tries: 4, minutes: 90 }, ctx);
			const steps = await until(
				held.steps!,
				([first, , , review]) => first?.minutes === 90 && review?.tries === 1,
				within("the changed steps", ctx),
			);
			assert.deepEqual(steps[0], { ...unset("default"), model: SMALL, thinking: "off", tries: 4, minutes: 90 });
			assert.deepEqual(steps[3], { ...unset("review"), model: LARGE, tries: 1 });
			const settings = await until(held.settings!, ({ tries }) => tries === 4, within("the settings", ctx));
			assert.deepEqual(settings.model, { ...SMALL, thinking: "off" });
		});
	});

	it("a history is there for who sees the factory, and for nobody else", async () => {
		const work = { workspace: world.pi, thing: factory, repository: "acme/shop", key: "pull:12" };
		const steps = await world.as(async (ctx) =>
			until((await ctx.get(StepHistory, work)).steps, () => true, within("the history", ctx)),
		);
		assert.deepEqual(steps, []);
		const stranger = await person(world.server, { name: "Mallory" }, context);
		await assert.rejects(
			world.as(async (ctx) => ctx.get(StepHistory, work), stranger),
			{ code: "forbidden" },
		);
	});
});
