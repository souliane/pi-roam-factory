// The questions the agents asked, on the server (`QuestionStore`): one row per question from the call that asked it
// until its answer reached the agent, and one persisted job per open question that follows its card (`follow.ts`), so a
// restart resumes every one. A question that an agent closed (answered in the chat, or taken back) keeps its row, closed, for
// its card's words, until its session is removed.

import {
	and,
	type ColumnsOf,
	type Ctx,
	epochNow,
	eq,
	type FacetHost,
	type Implementation,
	type PiRoamPrincipal,
	query,
	type StoreSelf,
	type Table,
} from "@earendil-works/pi-roam/v1";
import { followed } from "./follow.ts";
import { Follow } from "./jobs.ts";
import { QuestionStore } from "./own.server.ts";
import type { Asked } from "./own.ts";
import { NOBODY, Questions, questionOf } from "./tables.ts";

/** Serves `QuestionStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(QuestionStore, (_params, self) => {
		const questions = self.table(Questions);
		const follow = self.job(Follow, {
			run: async ({ request }, ctx) => {
				const read = (reading: Ctx<PiRoamPrincipal>) =>
					self.tx(async (tx) => {
						const row = await tx.get(questions, { request });
						return row === undefined ? undefined : questionOf(row);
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
					map: questionOf,
					reads: ["session", "asked", "chat", "backWhy", "backBy"],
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
					tx.put(questions, { request, session, open: true, asked, chat: null, backWhy: "", backBy: NOBODY });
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
			...closings(self, questions),
			forget: ({ session }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(questions, (row) => eq(row.session, session));
					return null;
				}, ctx),
		};
	});
}

/** What an agent closes a question with, recorded before its card is withdrawn. */
function closings(
	self: StoreSelf<PiRoamPrincipal>,
	questions: Table<ColumnsOf<typeof Questions>, ["request"]>,
): Pick<Implementation<typeof QuestionStore>, "settling" | "takingBack"> {
	return {
		settling: ({ session, settling: { request, text, conversation } }, ctx) =>
			self.tx(async (tx) => {
				const row = await tx.get(questions, { request });
				if (row?.session !== session || !row.open) return false;
				tx.update(
					questions,
					{ request },
					{ chat: { text, at: epochNow(), conversation }, backWhy: "", backBy: NOBODY },
				);
				return true;
			}, ctx),
		takingBack: ({ session, takingBack: { request, why, conversation } }, ctx) =>
			self.tx(async (tx) => {
				const row = await tx.get(questions, { request });
				if (row?.session !== session) return false;
				// Closed so already: the call ran a second time.
				if (!row.open) return row.backWhy !== "";
				tx.update(questions, { request }, { chat: null, backWhy: why, backBy: conversation });
				return true;
			}, ctx),
	};
}
