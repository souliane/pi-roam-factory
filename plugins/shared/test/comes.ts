// The one way to wait in a loop. A test that runs out of time counts as failed, but its body goes on: a loop of its own
// would look again for ever, and the file's process with it.
import { setTimeout as pause } from "node:timers/promises";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";

/** What `look` finds, once it finds something; a test that runs out of time says `what` it waited for. */
export async function comes<T>(
	what: string,
	look: () => T | false | undefined | Promise<T | false | undefined>,
): Promise<T> {
	const { abortSignal } = within(what, context);
	while (true) {
		const found = await look();
		if (found !== false && found !== undefined) return found;
		await pause(50, undefined, abortSignal === undefined ? {} : { signal: abortSignal });
	}
}
