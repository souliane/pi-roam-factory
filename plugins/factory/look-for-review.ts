// One look at a stranger's change, for the session that reviews it, and the note of how much of the change was shown: a
// review can't pass what its agent never saw (`engine/pass.ts`).

import { type Context, invalid, type SessionId, type Tx } from "@earendil-works/pi-roam/v1";
import { machineOf } from "./engine-call.ts";
import { lookAt, notShownIn } from "./look-at-change.ts";
import { factsOf, withPiece } from "./session-facts.ts";
import type { Parts } from "./store-parts.ts";
import type { Look, Seen } from "./stranger-review.ts";

type Asked = { readonly session: SessionId; readonly look: Look };

export async function lookForReview(parts: Parts, { session, look }: Asked, ctx: Context): Promise<Seen> {
	const { run, factory, diff } = await parts.tx((own) => underReview(parts, own, session), ctx);
	const machine = await machineOf(parts.reach, factory, ctx);
	if (machine === undefined) throw invalid("args", "The machine can't be reached now. Try again in a minute.");
	const seen = await lookAt(machine.env, { folder: run.folder, diff }, look, ctx);
	if (look.path !== undefined) return seen;

	const piece = { from: look.from?.byte ?? 0, to: seen.next?.byte ?? null, files: notShownIn(seen.text) };
	await parts.tx(async (own) => {
		const now = await own.get(parts.rows.sessions, { run: run.run });
		if (now !== undefined) own.update(parts.rows.sessions, { run: now.run }, { facts: withPiece(now, piece) });
	}, ctx);
	return seen;
}

async function underReview({ rows }: Parts, tx: Tx, session: SessionId) {
	const run = (await rows.runsOf(tx, session)).find(({ status }) => status === "working");
	const factory = run === undefined ? undefined : await tx.get(rows.factories, { factory: run.factory });
	const diff = run === undefined ? undefined : factsOf(run).diff;
	if (run === undefined || factory === undefined || diff === undefined)
		throw invalid("args", "There is no change to look at any more.");
	return { run, factory, diff };
}
