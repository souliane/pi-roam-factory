// The question of version 0.0.2 about settings from a repository or a new version. Nobody asks it any more; its cards
// stay in the Inbox's history, which needs its shape and its words. Data only: every facet imports it.

import { arr, editor, obj, oneOf, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";

export const OldQuestion = factoryPlugin.request("code-question", {
	version: 1,
	input: obj({
		about: oneOf("repository", "shipped"),
		/** `owner/name`; `""`: a new version. */
		repository: str({ max: 140 }),
		url: str({ max: 2000 }),
		changes: arr(str(), { min: 1 }),
	}),
	answer: obj({ take: arr(str({ max: 500 }), { max: 2000 }) }),
	answeredBy: { atLeast: editor },
	notice: false,
	lasts: 90 * 86_400_000,
	title: messages.message("oldQuestion"),
	describe: ({ repository }) =>
		`Settings from ${repository === "" ? "a new version" : repository}: this card is from an older version of Factory.`,
	waiting: "Waiting for an answer",
});
