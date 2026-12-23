// The time now for everything a page shows, kept current by one clock while any of it is shown.

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;

/** The time now, read again twice a minute while a component shows it. */
export function useNow(): number {
	return useSyncExternalStore(clock.subscribe, clock.read, clock.read);
}

const clock = halfMinuteClock();

/** A store of the time whose timer runs only while someone listens. */
function halfMinuteClock() {
	const STEP = MINUTE / 2;
	const listeners = new Set<() => void>();
	let now = 0;
	let timer: ReturnType<typeof setInterval> | undefined;
	const rounded = () => Math.floor(Date.now() / STEP) * STEP;
	return {
		read: () => (timer === undefined ? rounded() : now),
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			if (timer === undefined) {
				now = rounded();
				timer = setInterval(() => {
					now = rounded();
					for (const notify of listeners) notify();
				}, STEP);
			}
			return () => {
				listeners.delete(listener);
				if (listeners.size > 0) return;
				clearInterval(timer);
				timer = undefined;
			};
		},
	};
}
