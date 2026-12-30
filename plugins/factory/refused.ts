// The refusal of what can't be done as it was asked for, in the words of the plugin's own texts.

import { type DataKeys, invalid, type MessageArgs, type MessagesOf } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";

type Texts = MessagesOf<typeof messages>;

/** `about`: what the text of `key` asks for, such as a repository's name. */
export function refused<K extends DataKeys<Texts>>(key: K, ...about: MessageArgs<Texts[K]>) {
	const message = messages.message(key, ...about);
	return invalid("args", `souliane.factory: ${messages.in(undefined).render(message)}`, { message });
}

/** Why something isn't done or asked for a chat: for its agent alone, so in no catalog. */
export function notAsked(why: string) {
	return invalid("args", `souliane.factory: ${why}`);
}
