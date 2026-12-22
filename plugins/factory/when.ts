// Times in words ("5 minutes ago", "in 2 hours"), kept current by one clock while any is shown.

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** `at` as seen from `now`, in its largest whole unit and `locale`'s words; under a minute "now". */
export function inWords(at: number, now: number, locale: string | undefined): string {
	const distance = at - now;
	const size = Math.abs(distance);
	const words = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
	if (size < MINUTE) return words.format(0, "second");
	if (size < HOUR) return words.format(Math.trunc(distance / MINUTE), "minute");
	if (size < DAY) return words.format(Math.trunc(distance / HOUR), "hour");
	return words.format(Math.trunc(distance / DAY), "day");
}

/** `at` by the clock, with the day of the week unless it is today. */
export function clockInWords(at: number, now: number, locale: string | undefined): string {
	const today = new Date(at).toDateString() === new Date(now).toDateString();
	return new Intl.DateTimeFormat(locale, {
		...(today ? {} : { weekday: "long" }),
		hour: "numeric",
		minute: "2-digit",
	}).format(at);
}

/** A number of minutes as a length ("10 minutes", "2 hours", "1 day"), in `locale`'s words. */
export function lengthInWords(minutes: number, locale: string | undefined): string {
	const units = [
		["day", 24 * 60],
		["hour", 60],
		["minute", 1],
	] as const;
	const [unit, length] = units.find(([, each]) => minutes % each === 0) ?? units[2];
	return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(minutes / length);
}

/** A time of day (`07:00`) as `locale` writes it. */
export function timeInWords(at: string, locale: string | undefined): string {
	const time = new Date(`2000-01-01T${at}:00Z`);
	return new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" }).format(time);
}

/** The name of a day of the week, `index` 0 a Monday, in `locale`'s words. */
export function dayName(index: number, width: "long" | "short", locale: string | undefined): string {
	// 3 January 2000 was a Monday.
	const day = new Date(Date.UTC(2000, 0, 3 + index));
	return new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" }).format(day);
}

/** The time zone of the reader's device. */
export function deviceZone(): string {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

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
