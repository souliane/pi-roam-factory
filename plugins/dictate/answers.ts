// What a conversation's agent newly says, from the views of it a page follows. Pure. What was there when the following
// began is old and never told; a sentence is told once.

import type { AssistantMessage, ConversationView, EntryRecord, LiveState } from "@earendil-works/pi-roam/v1/web";
import { Speakable } from "./speakable.ts";

/** News of one answer (`answer`: its message's time): the sentences that came. */
export type News = { readonly answer: number; readonly sentences: readonly string[] };

type Message = Pick<AssistantMessage, "content" | "timestamp"> & { readonly stopReason?: string };

export class NewAnswers {
	readonly #language: string | undefined;
	/** The newest committed entry seen. */
	#seen: number;
	/** The answer being written: a speaker per text of it, by its place in the message. */
	#open: { readonly answer: number; readonly texts: Map<number, Speakable> } | undefined;

	/** Whether the newest run was stopped by a person, as the last view had it. */
	#stopped: boolean;

	/** Follows from `view` on: an answer being written there is told from its next sentence. */
	constructor(view: ConversationView, language?: string) {
		this.#language = language;
		this.#seen = view.entries.at(-1)?.id ?? 0;
		this.#stopped = wasStopped(view);
		const written = writtenIn(view);
		if (written === undefined) return;
		const texts = this.#textsOf(written.timestamp);
		for (const { at, text } of textsOf(written)) this.#speaker(texts, at).skip(text);
	}

	/** What `view`, the next one, brings: `"stopped"` when a person stopped the agent, whatever it said last. */
	next(view: ConversationView): News[] | "stopped" {
		const added = view.entries.filter(({ id }) => id > this.#seen).flatMap((entry) => messageOf(entry) ?? []);
		this.#seen = Math.max(this.#seen, view.entries.at(-1)?.id ?? 0);
		const before = this.#stopped;
		this.#stopped = wasStopped(view);
		if ((this.#stopped && !before) || added.some(({ stopReason }) => stopReason === "aborted")) return "stopped";
		const committed = added.filter((message) => hasText(message));
		const written = writtenIn(view);
		const news: News[] = [];
		// Of several answers that came at once unseen (a page that slept), only the newest is news.
		const unseen = committed.filter(({ timestamp }) => timestamp !== this.#open?.answer);
		for (const message of committed) {
			if (unseen.includes(message) && (message !== unseen.at(-1) || written !== undefined)) continue;
			news.push(this.#tell(message, true));
		}
		if (written !== undefined) news.push(this.#tell(written, false));
		return news;
	}

	#tell(message: Message, over: boolean): News {
		const answer = message.timestamp;
		const texts = this.#textsOf(answer);
		const sentences = textsOf(message).flatMap(({ at, text, last }) =>
			this.#speaker(texts, at).next(text, over || !last),
		);
		return { answer, sentences };
	}

	/** The speakers of `answer`, which is the one being written from now on. */
	#textsOf(answer: number): Map<number, Speakable> {
		if (this.#open?.answer !== answer) this.#open = { answer, texts: new Map() };
		return this.#open.texts;
	}

	#speaker(texts: Map<number, Speakable>, at: number): Speakable {
		const speaker = texts.get(at) ?? new Speakable(this.#language);
		texts.set(at, speaker);
		return speaker;
	}
}

function wasStopped(view: ConversationView): boolean {
	return liveIn(view)?.runFailure?.reason === "aborted";
}

/** The run under way in `view`. */
function liveIn(view: ConversationView): LiveState | undefined {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Pi Roam's own document under this name, untyped among all documents
	return view.docs["pi.live"] as LiveState | undefined;
}

/** The answer being written in `view`, once it has words and until it is committed. */
function writtenIn(view: ConversationView): Message | undefined {
	const message: Message | undefined = liveIn(view)?.generation?.message;
	if (message === undefined || !hasText(message)) return undefined;
	return view.entries.some((entry) => messageOf(entry)?.timestamp === message.timestamp) ? undefined : message;
}

/** The agent's message an entry holds. */
function messageOf(entry: EntryRecord): Message | undefined {
	const message = entry.kind === "pi.assistant" ? entry.model?.[0] : undefined;
	return message?.role === "assistant" ? message : undefined;
}

/** What a message says to the person: its texts by their place, never its thinking or calls; `last`: nothing follows. */
function textsOf({ content }: Message) {
	return content.flatMap((part, at) =>
		part.type === "text" ? [{ at, text: part.text, last: at === content.length - 1 }] : [],
	);
}

function hasText(message: Message): boolean {
	return textsOf(message).some(({ text }) => text.trim() !== "");
}
