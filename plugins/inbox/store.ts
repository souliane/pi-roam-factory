// The questions the agents asked, on the server (`QuestionStore`): one row per question from the call that asked it
// until its answer reached the agent, and one persisted job per open question that follows its card (`follow.ts`), so a
// restart resumes every one. A question answered in the chat keeps its row, closed, for its card's words, until its
// session is removed.

import {
	and,
	bool,
	type Ctx,
	epochNow,
	eq,
	type FacetHost,
	json,
	nul,
	obj,
	type PiRoamPrincipal,
	query,
	SessionId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { followed } from "./follow.ts";
import { ChatWords, QuestionStore } from "./own.server.ts";
import { Asked, RequestKey } from "./own.ts";
import { inboxPlugin } from "./plugin.ts";

/** One row per question (see the file's head). `by_session`: a session's open ones, in their requests' order (asked). */
const Questions = inboxPlugin.table("questions", {
	version: 1,
	columns: {
		request: str<Asked["request"]>(),
		session: SessionId,
		open: bool(),
		asked: json(Asked, { version: 1 }),
		chat: json(union([ChatWords, nul()]), { version: 1 }),
	},
	key: ["request"],
	indexes: { by_session: ["session", "open"] },
});

/** Follows one question's card; its result, whether it was answered in the chat. */
const Follow = inboxPlugin.job("follow", {
	version: 1,
	args: obj({ request: RequestKey }),
	result: obj({ chat: bool() }),
	persist: { resume: "rerun" },
});

/** Serves `QuestionStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(QuestionStore, (_params, self) => {
		const questions = self.table(Questions);
		const follow = self.job(Follow, {
			run: async ({ request }, ctx) => {
				const read = (reading: Ctx<PiRoamPrincipal>) =>
					self.tx(async (tx) => {
						const row = await tx.get(questions, { request });
						return row === undefined ? undefined : { session: row.session, asked: row.asked, chat: row.chat };
					}, reading);
				return { chat: await followed(read, ctx) };
			},
			finish: async (outcome, tx) => {
				const { request } = outcome.args;
				// Its run ends only answered or cut off (five crashes in a row): an open question is followed again.
				if (outcome.kind === "failed") tx.start(follow, { request }, { key: request });
				else if (!outcome.result.chat) tx.delete(questions, { request });
				else if ((await tx.get(questions, { request })) !== undefined)
					tx.update(questions, { request }, { open: false });
			},
		});
		return {
			questions: self.queries(
				questions,
				{
					map: ({ session, asked, chat }) => ({ session, asked, chat }),
					reads: ["session", "asked", "chat"],
				},
				// The key: one row or none.
				{
					of: ({ request }: { request: Asked["request"] }) =>
						query(Questions).where((row) => eq(row.request, request)),
				},
			),
			asked: ({ session, asked }, ctx) =>
				self.tx(async (tx) => {
					const { request } = asked;
					if ((await tx.get(questions, { request })) !== undefined) return null;
					tx.put(questions, { request, session, open: true, asked, chat: null });
					tx.start(follow, { request }, { key: request });
					return null;
				}, ctx),
			open: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const open: Asked[] = [];
					const rows = query(Questions)
						.where((row) => and(eq(row.session, session), eq(row.open, true)))
						.orderBy((row) => row.request, "asc");
					for await (const { asked } of tx.rows(questions, rows)) open.push(asked);
					return open;
				}, ctx),
			settling: ({ session, settling: { request, text, conversation } }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(questions, { request });
					if (row?.session !== session || !row.open) return false;
					tx.update(questions, { request }, { chat: { text, at: epochNow(), conversation } });
					return true;
				}, ctx),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(questions, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}
