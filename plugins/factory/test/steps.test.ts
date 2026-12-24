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
import { issue, nothing, World } from "./kit.ts";
import { THING } from "./rows.ts";
import { SETTINGS } from "./sample.ts";

const SMALL = { provider: "p1" as ProviderId, model: "small" as ModelId };
const LARGE = { provider: "p1" as ProviderId, model: "large" as ModelId };

describe("what holds for a step", () => {
	const settings = { ...SETTINGS, model: { ...SMALL, thinking: "low" as const } };

	it("is its own, else the default's, else the shipped one", () => {
		const skills = ["python" as SkillName];
		const steps = stepsOf(
			[
				{ ...unset("default"), minutes: 60, skills },
				{ ...unset("review"), model: LARGE, thinking: "high" },
				{ ...unset("ship"), minutes: 30, skills: [] },
			],
			settings,
		);
		assert.deepEqual(inEffect(steps, "code"), {
			model: { ...SMALL, thinking: "low" },
			minutes: 60,
			skills,
		});
		assert.deepEqual(inEffect(steps, "review"), {
			model: { ...LARGE, thinking: "high" },
			minutes: 60,
			skills,
		});
		assert.deepEqual(inEffect(steps, "ship"), {
			model: { ...SMALL, thinking: "low" },
			minutes: 30,
			skills: [],
		});
		assert.deepEqual(inEffect(stepsOf([], SETTINGS), "code"), { model: null, minutes: 240, skills: [] });
	});

	it("is the review's for a second look", () => {
		const steps = stepsOf(
			[
				{ ...unset("code"), minutes: 30 },
				{ ...unset("review"), model: LARGE },
			],
			settings,
		);
		assert.deepEqual(inEffect(steps, "second"), inEffect(steps, "review"));
	});

	it("is listed for every step, in one order", () => {
		assert.deepEqual(
			stepsOf([unset("ship")], settings).map(({ step }) => step),
			[...STEPS],
		);
	});
});

it("a reason that the table doesn't know is shown as none", () => {
	const line = {
		factory: THING,
		name: "acme/shop",
		key: "acme/shop#12",
		at: epochOf(1),
		order: 0,
		note: "",
		words: "",
	};
	const step = {
		...line,
		from: "found",
		to: "reviewing",
		when: "Reviewing is due",
		by: "factory",
		session: "",
	} as const;
	const shown = (only: string) => takenStep({ ...step, only, session: "" as SessionId }).only;
	assert.deepEqual([" eo", "_o", "the review passed", ""].map(shown), ["", "", "the review passed", ""]);
});

describe("on a server", () => {
	let world: World;
	let factory: FactoryId;
	before(async () => {
		world = await World.open();
		factory = await world.factory(["Done."], []);
	});
	after(() => world?.close());

	it("a step is changed field by field, and the default's model is the settings' own", async () => {
		await world.with(factory, async (held, ctx) => {
			await held.changeStep!({ step: "review", model: LARGE, minutes: 45 }, ctx);
			await held.changeStep!({ step: "review", minutes: null, thinking: "low" }, ctx);
			await held.changeStep!({ step: "default", model: SMALL, minutes: 90 }, ctx);
			const steps = await until(
				held.steps!,
				([first, , review]) => first?.minutes === 90 && review?.thinking === "low",
				within("the changed steps", ctx),
			);
			assert.deepEqual(steps[0], { ...unset("default"), model: SMALL, thinking: "off", minutes: 90 });
			assert.deepEqual(steps[2], { ...unset("review"), model: LARGE, thinking: "low" });
			const settings = await until(held.settings!, ({ model }) => model !== null, within("the settings", ctx));
			assert.deepEqual(settings.model, { ...SMALL, thinking: "off" });
		});
	});

	it("what a review found is there for who answers the cards, as plain text, and not for who may only look", async () => {
		const shop = await world.factory(["Done."]);
		const item = issue({ state: "findings" });
		const found = ["src/shop.ts:3: Anybody gets in.\u202E"];
		const at = { key: item.key, when: "the session ended", only: "", by: "agent", note: "" } as const;
		const steps = [{ ...at, from: "reviewing", to: "findings", found } as const];
		world.says({ answer: { ...nothing, items: [item], steps } });
		await world.ran(shop, "code");
		const work = { workspace: world.pi, thing: shop, repository: "acme/shop", key: item.key };
		const seenBy = (who?: Parameters<typeof world.as>[1]) =>
			world.as(
				async (ctx) =>
					until((await ctx.get(StepHistory, work)).steps, (list) => list.length > 0, within("the step", ctx)),
				who,
			);
		assert.deepEqual((await seenBy())[0]?.found, ["src/shop.ts:3: Anybody gets in.⟨U+202E⟩"]);
		const viewer = await person(world.server, { name: "Ada", in: [world.pi], role: "viewer" }, context);
		assert.deepEqual((await seenBy(viewer))[0]?.found, []);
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
