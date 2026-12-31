// How long the factory's agents keep asking a model that is overloaded: which sessions get more tries than Pi gives, and
// that a piece of work outlasts such a model without a pause of the factory.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
	type AnyKind,
	BACKGROUND_CONTEXT as context,
	idOf,
	type SessionId,
	ThingsList,
	until,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testHarness,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { HarnessSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { REPOSITORY } from "../../shared/test/repository.ts";
import { AdviceKind } from "../advice.ts";
import { CodeKind, ReviewKind, SecondReviewKind, ShipKind } from "../reports.ts";
import { StrangerReviewKind } from "../stranger-review.ts";
import { issue, nothing, start, type World, worldForEach } from "./kit.ts";

describe("the tries of a session's model", () => {
	let server: TestServer;
	before(async () => {
		server = await testServer({ plugins: [REPOSITORY, TEST_MODEL_PROVIDER] }, context);
	});
	after(async () => {
		await server?.close(context);
	});

	/** The retries a session is run with that holds a thing of `kind`, or none. */
	async function retriesWith(kind?: AnyKind): Promise<unknown> {
		const session = await testHarness(server, { plugins: [REPOSITORY] }, context);
		try {
			await session.harness(context);
			if (kind !== undefined) {
				const by = { kind: "person", person: (await owner(server, context)).person } as const;
				const made = { workspace: session.workspace, name: "Report", input: {}, by };
				const { thing } = await server.host.root(
					async (ctx) => makeThing(await ctx.get(Things, {}), kind as typeof CodeKind, made, ctx),
					context,
				);
				await session.held(thing, () => true, context);
			}
			return (await session.host.registry(HarnessSettings, context)).value.retry;
		} finally {
			await session.close(context);
		}
	}

	const PATIENT = { enabled: true, maxRetries: 14, baseDelayMs: 2000, maxAgentDelayMs: 60_000 };

	for (const [work, kind] of [
		["coding", CodeKind],
		["a review", ReviewKind],
		["a second look", SecondReviewKind],
		["a repair", ShipKind],
		["a review of a stranger's change", StrangerReviewKind],
	] as const)
		it(`are 14 more, over some ten minutes, in a session for ${work}`, async () => {
			assert.deepEqual(await retriesWith(kind), PATIENT);
		});

	it("are Pi's own in a chat", async () => {
		assert.equal(await retriesWith(), undefined);
	});

	it("are Pi's own in a session that only answers another agent's question", async () => {
		assert.equal(await retriesWith(AdviceKind), undefined);
	});
});

describe("a piece of work whose model is overloaded", () => {
	let world: World;
	worldForEach((opened) => {
		world = opened;
	});

	/** A step the scripted model can't read, and why it can't says `overloaded`: Pi takes that for worth another try. */
	const OVERLOADED = "\u0001call nothing overloaded";

	const failures = (entries: readonly EntryRecord[]) =>
		entries.filter(({ model }) => model?.[0]?.role === "assistant" && model[0].stopReason === "error").length;

	/** Gives the session's agent `model`, which its next try asks. */
	const give = (session: SessionId, model: ModelChoice) =>
		world.as(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the agent", ctx));
			const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
			const conversation = await until(agent.main, (main) => main !== null, within("its conversation", ctx));
			await agent.setModel!({ conversation: conversation!, model }, ctx);
		});

	// Its tries come 2, 4, 8, 16 and 32 seconds apart.
	it("goes on after five failures, and the factory never pauses", { timeout: 240_000 }, async () => {
		// Before the factory, so that its sessions are offered it.
		const answers = await world.model(["Done."]);
		const factory = await world.factory([OVERLOADED]);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
		const session = line!.building!;
		await world.transcript(session, "five failures", (now) => failures(now) === 5);
		await give(session, answers);
		const [run] = (await world.told(1)) as { ended: string }[];
		assert.equal(run!.ended, "finished");
		assert.equal(await world.with(factory, (held, ctx) => until(held.pause!, () => true, ctx)), null);
		// A pause that is over by now would have left its word: the factory tells a session to go on after one.
		const said = JSON.stringify(await world.transcript(session, "its words", () => true));
		assert.doesNotMatch(said, /could not be reached/);
	});
});
