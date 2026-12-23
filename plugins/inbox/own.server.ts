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
import { Asked, RequestKey, Settling } from "./own.ts";
import { inboxPlugin } from "./plugin.ts";

/** An answer taken from the chat, as kept: its words, when, and the conversation whose agent took it. */
export const ChatWords = obj({ text: str(), at: EpochMs, conversation: ConversationKey });

/** A question as kept: who asked it, and what was answered in the chat (`null`: nothing). */
export const Question = obj({ session: SessionId, asked: Asked, chat: union([ChatWords, nul()]) });

/** A question as kept (see `Question`). */
export type Question = Static<typeof Question>;

/** The questions asked, kept until their answer reached the agent; one answered in the chat, for its card. */
export const QuestionStore = inboxPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Keeps a question of session `session` and starts following its card; one kept already is left as it is. */
		asked: method(obj({ session: SessionId, asked: Asked })),
		/** Session `session`'s open questions, oldest first. */
		open: method(obj({ session: SessionId }), arr(Asked)),
		/** Records what was answered in the chat to an open question of session `session`; `false`: it has none such. */
		settling: method(obj({ session: SessionId, settling: Settling }), bool()),
		/** A question by its request, live: one row or none. */
		questions: queries(Question, { of: obj({ request: RequestKey }) }),
		/** Forgets session `session`'s questions. Safe to repeat. */
		forget: method(obj({ session: SessionId })),
	},
});
