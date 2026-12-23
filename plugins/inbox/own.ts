// What the plugin's own facets share and no other plugin uses.
//
// - `SessionQuestions { session }`: a session's open questions on the server, held by that session's worker alone, so an
//   agent lists and settles only its own session's.
// - `ChatAnswer { request }`: the answer an agent took from the chat, for the card it closed, or why an agent took the
//   question back.

import {
	arr,
	EpochMs,
	forbidden,
	int,
	method,
	nul,
	obj,
	opt,
	type RequestId,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ANSWER_MAX, CHOICE_MAX, CHOICES_MAX, QUESTION_MAX } from "./contract.ts";
import { inboxPlugin } from "./plugin.ts";

/** A request's id. */
export const RequestKey = str<RequestId>({ min: 1, max: 200 });

/** An answer's words. */
export const AnswerText = str({ min: 1, max: ANSWER_MAX });

/** A question as asked: its card's request, the conversation that asked, and that session's newest entry then. */
export const Asked = obj({
	request: RequestKey,
	conversation: ConversationKey,
	/** Durable's entry id: only a message placed after it can answer the question. */
	after: int({ min: 0 }),
	question: str({ min: 1, max: QUESTION_MAX }),
	choices: opt(arr(str({ min: 1, max: CHOICE_MAX }), { min: 1, max: CHOICES_MAX })),
});

/** A question as asked (see `Asked`). */
export type Asked = Static<typeof Asked>;

/** An answer a person gave in the chat, and the conversation whose agent took it from there. */
export const Settling = obj({ request: RequestKey, text: AnswerText, conversation: ConversationKey });

/** An answer taken from the chat (see `Settling`). */
export type Settling = Static<typeof Settling>;

/** Why a question is taken back, in the agent's words. */
export const Reason = str({ min: 1, max: 500 });

/** A question to take back, why, and the conversation whose agent does it. */
export const TakingBack = obj({ request: RequestKey, why: Reason, conversation: ConversationKey });

/** Session `session`'s open questions, on the server (see the file's head). */
export const SessionQuestions = inboxPlugin.remote("session-questions", {
	version: 2,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Keeps a question just asked, and follows its card until its answer reached the agent; once per request. */
		asked: method(Asked),
		/** The questions still open, oldest first. */
		open: method(obj({}), arr(Asked)),
		/** Records an answer given in the chat, before its card is withdrawn; refused for a question not open here. */
		settling: method(Settling),
		/** Records why a question is taken back, before its card is withdrawn; refused for one not open here. */
		takingBack: method(TakingBack),
	},
});

/** What `request`'s closed card shows: the chat's answer (`null`: none), or why it was taken back (`""`: it wasn't). */
export const ChatAnswer = inboxPlugin.remote("chat-answer", {
	version: 2,
	params: { request: RequestKey },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { chat: union([obj({ text: str(), at: EpochMs }), nul()]), takenBack: str() },
});

/** The refusal to close a question a session has not open: another session's, one answered, or none at all. */
export function notOpenHere(request: RequestId) {
	return forbidden(`souliane.inbox: ${request} is not an open question of this session (it may be answered already)`);
}
