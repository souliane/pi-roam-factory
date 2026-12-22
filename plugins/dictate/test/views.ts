// A conversation's views as a page gets them, as far as reading aloud reads them: committed entries and the answer being
// written.
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";

type Part = { readonly type: string };

/** An answer: committed as entry `id`, its message begun at `timestamp`; a plain string is a text of it. */
export type Answer = {
	readonly id: number;
	readonly role: "assistant" | "user";
	readonly timestamp: number;
	readonly content: readonly Part[];
	readonly stopReason: string;
};

export function answer(id: number, timestamp: number, ...parts: readonly (string | Part)[]): Answer {
	const content = parts.map((part) => (typeof part === "string" ? { type: "text", text: part } : part));
	return { id, role: "assistant", timestamp, content, stopReason: "stop" };
}

/** A person's message as entry `id`. */
export function person(id: number): Answer {
	return { ...answer(id, id * 10, "Please. Do this."), role: "user" };
}

export const thinking = (text: string) => ({ type: "thinking", thinking: text });
export const call = (name: string, args: object) => ({ type: "toolCall", id: "c", name, arguments: args });

/** The view of `entries`, with `written` the answer being written. */
export function view(entries: readonly Answer[], written?: Answer): ConversationView {
	return {
		conversation: { id: 1 },
		entries: entries.map(({ id, ...message }) => ({
			id,
			conversationId: 1,
			kind: message.role === "user" ? "pi.user" : "pi.assistant",
			model: [message],
		})),
		docs: written === undefined ? {} : { "pi.live": { run: {}, generation: { attempt: 1, message: written } } },
		// The parts of Durable's shapes nothing here reads are left out.
	} as unknown as ConversationView;
}
