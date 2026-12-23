// The questions' store as its two kinds of holder see it: a session's worker, its own session's open questions
// (`SessionQuestions`); a person, what a card they may read says its agent closed it with
// (`ChatAnswer`).

import {
	type Admission,
	allow,
	constant,
	deny,
	type FacetHost,
	type PiRoamPrincipal,
	Request,
} from "@earendil-works/pi-roam/v1";
import { QuestionStore } from "./own.server.ts";
import { ChatAnswer, notOpenHere, SessionQuestions } from "./own.ts";

const ADMITTED: Admission<Record<string, never>> = allow({});
const NOT_ITS_WORKER: Admission<never> = deny("souliane.inbox: a session's questions are its own agents' only");
const NO_PERSON: Admission<never> = deny("souliane.inbox: a card's words are for people");

/** Serves `SessionQuestions` and `ChatAnswer` on `host`. */
export function serveQuestions(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		SessionQuestions,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(QuestionStore, {});
			return {
				asked: (asked, ctx) => store.asked({ session, asked }, ctx),
				open: (_args, ctx) => store.open({ session }, ctx),
				settling: async (settling, ctx) => {
					if (!(await store.settling({ session, settling }, ctx))) throw notOpenHere(settling.request);
					return null;
				},
				takingBack: async (takingBack, ctx) => {
					if (!(await store.takingBack({ session, takingBack }, ctx))) throw notOpenHere(takingBack.request);
					return null;
				},
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(principal.kind === "worker" && principal.session === session ? ADMITTED : NOT_ITS_WORKER),
		},
	);
	host.serve(
		ChatAnswer,
		({ request }, _principal, _admitted, self) => {
			// Held as the caller, whom Things lets in on a request they may read: this object is live only then.
			const card = self.get(Request, { request });
			const kept = self.liveQuery(self.get(QuestionStore, {}).questions.of, { request }, { first: 1 });
			return {
				chat: self.derive([card.state, kept], ([, { rows }]) => {
					const chat = rows[0]?.chat ?? null;
					return chat === null ? null : { text: chat.text, at: chat.at };
				}),
				takenBack: self.derive([card.state, kept], ([, { rows }]) => rows[0]?.back?.why ?? ""),
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "person" ? ADMITTED : NO_PERSON) },
	);
}
