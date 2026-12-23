// A question about new values that is dropped in the moment its card is made. On a real server that moment can't be met at
// will, so here the server is played.

import assert from "node:assert/strict";
import { it } from "node:test";
import { constant, Request } from "@earendil-works/pi-roam/v1";
import { People, RequestOutcomeOf, Things } from "@earendil-works/pi-roam/v1/server";
import type { CodeParts } from "../code-parts.ts";
import { askJob } from "../code-questions.ts";

type AskJob = { readonly run: (args: { readonly question: string }, ctx: unknown) => Promise<unknown> };

it("a card whose question was dropped while it was made is taken back, and nothing is taken over", async () => {
	const done: string[] = [];
	let row: object | undefined = { question: "q1", person: "ada", changes: [] };
	const raise = async () => {
		done.push("card made");
		row = undefined;
		return { request: "r1" };
	};
	const withdraw = async () => {
		done.push("card taken back");
	};
	const served = new Map<unknown, object>([
		[Things, { raise }],
		[RequestOutcomeOf, { outcome: constant({ kind: "open" }) }],
		[People, { named: async () => ({ name: "Ada" }) }],
		[Request, { withdraw }],
	]);
	const ctx = { get: async (remote: unknown) => served.get(remote) };
	const tx = { get: async () => row, update: () => done.push("card noted") };
	const parts = {
		self: { job: (_job: unknown, made: AskJob) => made, tx: (fn: (own: typeof tx) => unknown) => fn(tx) },
		reach: { host: () => ({ root: (fn: (own: typeof ctx) => unknown) => fn(ctx) }) },
	};
	const job = askJob(parts as unknown as CodeParts) as unknown as AskJob;
	assert.deepEqual(await job.run({ question: "q1" }, ctx), { took: [], problems: [], failed: [] });
	assert.deepEqual(done, ["card made", "card taken back"]);
});
