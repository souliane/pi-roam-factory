// Following a value for as long as a context lasts.

import { type Context, until, type Watchable } from "@earendil-works/pi-roam/v1";

/** Runs `act` on what `source` says now and after each change, until `ctx` ends. */
export async function eachChange<T>(source: Watchable<T>, act: (now: T) => Promise<void>, ctx: Context): Promise<void> {
	// Followed all the time: what nobody follows is another object at each look.
	const following = await source.watch(ctx);
	try {
		while (true) {
			const now = source.value;
			await act(now);
			await until(source, (next) => next !== now, ctx);
		}
	} finally {
		await following.stop();
	}
}
