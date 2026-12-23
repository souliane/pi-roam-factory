// How a session of a loop hands in its result: a thing the plugin puts into it.

import { bool, editor, invalid, method, obj, opt, type Static, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { loopsPlugin } from "./plugin.ts";

/** A run's result. */
export const HandIn = obj({
	/** One line: what it is and the most important thing in it. */
	title: str({ min: 1, max: 200 }),
	/** Markdown. */
	text: str({ max: 200_000 }),
	nothing_new: opt(bool()),
});

/** A run's result (see `HandIn`). */
export type HandIn = Static<typeof HandIn>;

/** In a session of a loop: takes its result. A later one replaces it until the session's run ended. */
export const ResultKind = loopsPlugin.thing("result", {
	version: 1,
	input: obj({}),
	methods: { handIn: method(HandIn) },
	ticks: {
		report: { label: messages.message("tickResult"), for: "agents", gives: ["handIn"], atLeast: editor },
	},
});

/** Refuses a result that says nothing. */
export function mustSaySomething({ text, nothing_new: nothingNew }: HandIn): void {
	if (text.trim() !== "" || nothingNew === true) return;
	throw invalid("args", "The result was not taken: `text` is empty. Say `nothing_new: true` when there is nothing.");
}
