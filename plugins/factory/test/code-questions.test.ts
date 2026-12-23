// A question about new values that is dropped in the moment its card is made. On a real server that moment can't be met at
// will, so here the server is played.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { constant, Request } from "@earendil-works/pi-roam/v1";
import { People, RequestOutcomeOf, Things } from "@earendil-works/pi-roam/v1/server";
import type { CodeParts } from "../code-parts.ts";
import { askJob } from "../code-questions.ts";

type AskJob = {
	readonly run: (args: { readonly question: string }, ctx: unknown) => Promise<unknown>;
	readonly finish: (outcome: object, tx: unknown) => Promise<unknown>;
};

/** Runs the job of a question that is dropped before it runs, or while its card is made; answers what was done. */
async function dropped(when: "before" | "meanwhile"): Promise<readonly string[]> {
	const done: string[] = [];
	const row = { question: "q1", person: "ada", changes: when === "before" ? [] : ["a change"] };
	const raise = async () => {
		done.push("card made, or found");
		row.changes = [];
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
	const tx = {
		get: async () => row,
		update: () => done.push("card noted"),
		delete: () => done.push("row gone"),
		put: () => done.push("asked anew"),
	};
	const parts = {
		self: { job: (_job: unknown, made: AskJob) => made, tx: (fn: (own: typeof tx) => unknown) => fn(tx) },
		reach: { host: () => ({ root: (fn: (own: typeof ctx) => unknown) => fn(ctx) }) },
	};
	const job = askJob(parts as unknown as CodeParts) as unknown as AskJob;
	const args = { question: "q1" };
	const result = await job.run(args, ctx);
	assert.deepEqual(result, { took: [], problems: [], failed: [] });
	await job.finish({ kind: "done", args, result }, tx);
	return done;
}

const TAKEN_BACK = ["card made, or found", "card taken back", "row gone"];

describe("a question that is dropped", () => {
	it("while its card is made takes the card back, and nothing is taken over", async () => {
		assert.deepEqual(await dropped("meanwhile"), TAKEN_BACK);
	});

	it("while the server was stopped, too: the card may be there, though nobody noted it", async () => {
		assert.deepEqual(await dropped("before"), TAKEN_BACK);
	});
});
