// The job that cleans up after the older runs of one list: what goes when is decided in `tidy.ts`.

import { epochNow, NO_TIME } from "@earendil-works/pi-roam/v1";
import { none } from "../shared/none.ts";
import { archivedAt, archiveSession, removeSession } from "../shared/session-end.ts";
import type { LoopId } from "./contract.ts";
import { dropResult } from "./document.ts";
import { Tidy } from "./jobs.ts";
import { type Own, type Parts, wordsOf } from "./store-parts.ts";
import type { RunLine } from "./tables.ts";
import { type Chore, choresOf, whoseIs } from "./tidy.ts";

export function tidyJob(parts: Parts) {
	const { self, rows, tx } = parts;
	return self.job(Tidy, {
		run: async ({ list }, ctx) => {
			const chores = await tx(async (own) => {
				// A list that is gone keeps nothing: its sessions go at once.
				const days = (await own.get(rows.lists, { list }))?.keepDays ?? 0;
				return choresOf(await rows.runsLeft(own, list), await rows.loopsOf(own, list), days, epochNow());
			}, ctx);
			const failed: { loop: LoopId; text: string }[] = [];
			for (const chore of chores) {
				try {
					await done(parts, chore, ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					const text = `An older run could not be cleaned up: ${wordsOf(error)}`;
					failed.push({ loop: chore.run.loop, text });
				}
			}
			return { failed };
		},
		finish: async (outcome, own) => {
			if (outcome.kind !== "done") return;
			const { list } = outcome.args;
			const at = epochNow();
			for (const { loop, leftover } of await rows.loopsOf(own, list)) {
				const text = outcome.result.failed.find((each) => each.loop === loop)?.text;
				if (text === leftover?.text) continue;
				own.update(rows.loops, { list, loop }, { leftover: text === undefined ? null : { text, at } });
			}
		},
	});
}

/** Does one chore and writes down what is left. */
async function done(parts: Parts, { kind, run: row }: Chore, ctx: Own): Promise<unknown> {
	const { rows, tx } = parts;
	const { run } = row;
	switch (kind) {
		case "trim":
			return note(parts, run, { result: null }, ctx);
		case "forget":
			if (row.remains === "kept") return note(parts, run, { left: false, result: null }, ctx);
			return tx(async (own) => own.delete(rows.runs, { run }), ctx);
		case "drop-result":
			await dropResult(row, ctx);
			return note(parts, run, { document: none() }, ctx);
		case "archive":
		case "remove": {
			const whose = await whoseIs(parts.host(), row, ctx);
			if (whose !== "ours") return note(parts, run, { remains: whose === "gone" ? "gone" : "kept" }, ctx);
			return kind === "archive" ? archive(parts, row, ctx) : remove(parts, row, ctx);
		}
	}
}

function note({ rows, tx }: Parts, run: string, change: Partial<RunLine>, ctx: Own): Promise<unknown> {
	return tx(async (own) => own.update(rows.runs, { run }, change), ctx);
}

async function archive(parts: Parts, { run, person, session }: RunLine, ctx: Own): Promise<unknown> {
	// Written down first: what is found archived later is ours only if we said so.
	await note(parts, run, { remains: "archiving" }, ctx);
	try {
		await archiveSession(parts.host(), session, ctx);
	} catch (error) {
		await note(parts, run, { remains: "there" }, ctx);
		throw error;
	}
	const at = (await archivedAt(parts.host(), person, session, ctx)) ?? NO_TIME;
	return note(parts, run, { remains: "archived", archivedAt: at }, ctx);
}

async function remove(parts: Parts, { run, session, person, workspace, machine }: RunLine, ctx: Own) {
	await removeSession(parts.host(), parts.machines(), { session, person, workspace, machine }, ctx);
	return note(parts, run, { remains: "gone" }, ctx);
}
