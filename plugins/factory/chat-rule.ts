// Whether a session hands its work over to a factory: a chat in the project of one that wants it. The server alone knows
// where a session is and who started it, so the session's worker asks it before each call that could change something
// (`hand-over-worker.ts`).

import { method, obj, oneOf, Server, SessionId, type Static } from "@earendil-works/pi-roam/v1";
import { factoryPlugin } from "./plugin.ts";

/** `chat`: it hands its work over; `free`: a factory started it, or it is in no such project. */
export const Standing = oneOf("chat", "free");

/** What a session is (see `Standing`). */
export type Standing = Static<typeof Standing>;

/** For the worker of `session` only. */
export const ChatRule = factoryPlugin.remote("chat-rule", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { standing: method(obj({}), Standing) },
});
