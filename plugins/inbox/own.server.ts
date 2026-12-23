// The questions' store's contract (`QuestionStore`), for the plugin's own server code only. It checks no caller: the
// objects over it (`session-questions.ts`) admit.

import {
	arr,
	bool,
	EpochMs,
	method,
	nul,
	obj,
	queries,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { Asked, RequestKey, Settling, TakingBack } from "./own.ts";
import { inboxPlugin } from "./plugin.ts";

/** An answer taken from the chat, as kept: its words, when, and the conversation whose agent took it. */
export const ChatWords = obj({ text: str(), at: EpochMs, conversation: ConversationKey });

/** Why a question was taken back, and by which conversation's agent. */
const Back = obj({ why: str(), conversation: ConversationKey });

/** A question as kept: who asked it, what was answered in the chat, and why it was taken back (`null`: neither). */
export const Question = obj({
	session: SessionId,
	asked: Asked,
	chat: union([ChatWords, nul()]),
	back: union([Back, nul()]),
});

/** A question as kept (see `Question`). */
export type Question = Static<typeof Question>;

/** The questions asked, kept until their answer reached the agent; one answered in the chat, for its card. */
export const QuestionStore = inboxPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		/** Keeps a question of session `session` and starts following its card; one kept already is left as it is. */
		asked: method(obj({ session: SessionId, asked: Asked })),
		/** Session `session`'s open questions, oldest first. */
		open: method(obj({ session: SessionId }), arr(Asked)),
		/** Records what was answered in the chat to an open question of session `session`; `false`: it has none such. */
		settling: method(obj({ session: SessionId, settling: Settling }), bool()),
		/** Records why an open question of session `session` is taken back; `false`: it has none such. Safe to repeat. */
		takingBack: method(obj({ session: SessionId, takingBack: TakingBack }), bool()),
		/** A question by its request, live: one row or none. */
		questions: queries(Question, { of: obj({ request: RequestKey }) }),
		/** Forgets session `session`'s questions. Safe to repeat. */
		forget: method(obj({ session: SessionId })),
	},
});
