// When a loop runs, in words.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { deviceZone } from "../shared/when.ts";
import { whenText } from "./contract.text.ts";
import type { When } from "./contract.ts";
import { messages } from "./messages.ts";

/** `when` in words, with its time zone where it isn't the reader's. */
export function WhenWords({ when }: { readonly when: When }) {
	return whenText(when, { ...useMessages(messages), readerZone: deviceZone() });
}
