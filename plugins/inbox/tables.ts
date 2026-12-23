// The table of the questions asked, with its first version, and a row as the rest of the plugin reads it.

import {
	bool,
	type ColumnsOf,
	evolveTable,
	json,
	nul,
	type RowOf,
	SessionId,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ChatWords, type Question } from "./own.server.ts";
import { Asked } from "./own.ts";
import { inboxPlugin } from "./plugin.ts";

// biome-ignore lint/nursery/noUnsafeTypeAssertion: no conversation has this key; a column can't be left empty
export const NOBODY = "" as ConversationKey;

/** One row per question. `by_session`: a session's open ones, in their requests' order (asked). */
export const FirstQuestions = inboxPlugin.table("questions", {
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

/** Version 2: why it was taken back, and by which conversation's agent (both `""`: it wasn't). */
export const Questions = evolveTable(FirstQuestions, (t) =>
	t.add("backWhy", str({ default: "" })).add("backBy", str<ConversationKey>({ default: NOBODY })),
);

type Line = RowOf<ColumnsOf<typeof Questions>>;

/** A row as the rest of the plugin reads it. */
export function questionOf({ session, asked, chat, backWhy, backBy }: Omit<Line, "request" | "open">): Question {
	return { session, asked, chat, back: backWhy === "" ? null : { why: backWhy, conversation: backBy } };
}
