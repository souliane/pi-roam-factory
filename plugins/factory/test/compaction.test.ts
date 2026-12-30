// A run that failed because Pi couldn't shorten its conversation: that holds for this session alone, unless the model
// gave no answer when it was asked for the summary.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { failureIn } from "../../shared/session-watch.ts";
import { issues, nothing, start, type World, worldForEach } from "./kit.ts";

let world: World;
worldForEach((opened) => {
	world = opened;
});

describe("a conversation Pi can't shorten", () => {
	it("is its session's failure alone, unless the model gave no summary", () => {
		const conversation = "c1" as ConversationKey;
		const of = (detail: string) => failureIn({ conversation, reason: "model_error", detail }).kind;
		const own = [
			"Compaction failed: Summarization hit the token limit; the summary is incomplete",
			"Compaction failed: Summarization produced no text",
			"Compaction was aborted",
		];
		for (const detail of own) assert.equal(of(detail), "failed", detail);
		assert.equal(of("Compaction failed: Summarization failed: 529 overloaded"), "unreachable");
	});

	it("pauses nothing, and its piece gets a fresh session", async () => {
		// The first step is also the answer to the request for a summary. It is a call, so there is no summary.
		const factory = await world.factory([{ tool: "bash", input: { command: "sleep 4" } }, "Done."]);
		const items = issues(7, 8);
		/** The engine starts the first `count` of them once, and lists them from then on. */
		const starts = (count: number) => {
			const listed = { ...nothing, items: items.slice(0, count) };
			const actions = listed.items.map((item) => start(item, { folder: world.clones }));
			world.says({ answer: { ...listed, actions } }, { answer: listed });
		};
		starts(1);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.building !== null);
		const first = line!.building!;
		await world.transcript(first, "its call", (now) => now.some(({ kind }) => kind === "pi.assistant"));
		starts(2);
		// More than the model takes: Pi has to shorten the conversation before it asks it again.
		await world.say(first, "x".repeat(600_000));
		const [told] = (await world.told(1)) as readonly { readonly ended: string }[];
		assert.equal(told!.ended, "failed");
		await world.board(
			factory,
			"a fresh session, and one for the other issue",
			(rows) => rows.length === 2 && rows.every(({ building }) => building !== null && building !== first),
		);
		assert.equal(await world.with(factory, (held, ctx) => until(held.pause!, () => true, ctx)), null);
	});
});
