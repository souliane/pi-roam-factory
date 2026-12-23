// What a session was when the server last said so, as the session itself keeps it, also over a restart: the text a chat
// gets (`instructions/chats.md`) is a section of its prompt, and Pi stores in the conversation which sections it was shown.
// The agent has no way to change that.

import type { Context } from "@earendil-works/pi-roam/v1";
import {
	CompactionEntry,
	type EntryRecord,
	type HookApi,
	ResetEntry,
	SystemEntry,
} from "@earendil-works/pi-roam/v1/worker";

/** The section's name in the prompt. */
export const SECTION = "factory";

const PAGE = 100;

/** Whether `api`'s conversation was last known as a chat that hands its work over; also `false`: never known. */
export async function wasAChat(api: Pick<HookApi, "entries">, context: Context): Promise<boolean> {
	const newest = new Newest();
	let page = await api.entries({ order: "descending" }, PAGE, undefined, context);
	while (true) {
		for (const entry of page.items) {
			const said = newest.next(entry);
			if (said !== undefined) return said;
		}
		if (page.next === undefined) return false;
		page = await api.entries({ order: "descending" }, PAGE, page.next, context);
	}
}

/** Reads a conversation from its end until an entry says it. */
class Newest {
	#isPlanned = false;

	next(entry: EntryRecord): boolean | undefined {
		if (SystemEntry.is(entry)) {
			this.#isPlanned = true;
			return saidIn(entry);
		}
		// After a new start all sections are told once more: what isn't among them is gone.
		return this.#isPlanned && (CompactionEntry.is(entry) || ResetEntry.is(entry)) ? false : undefined;
	}
}

/** Whether a change of the prompt brings our section (`true`) or takes it away; `undefined`: it leaves it as it is. */
function saidIn({ model = [] }: EntryRecord): boolean | undefined {
	const said = model.flatMap((message) => (message.role === "system" ? [message.sections?.[SECTION]] : []));
	const last = said.findLast((each) => each !== undefined);
	return last === undefined ? undefined : last !== null;
}
