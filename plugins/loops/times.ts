/// <reference lib="esnext.temporal" />
// When a loop runs next. Pure: the clock is given.
//
// A time of day is meant in its zone, summer and winter. Where the clocks jump over it, it is that much later (02:30
// becomes 03:30); where it comes twice, the first one counts, so it is once a day in every case.

import { type EpochMs, epochOf, epochPlus } from "@earendil-works/pi-roam/v1";
import { noSuchZone, WEEKDAYS, type When, type WhenInput } from "./contract.ts";

const MINUTE = 60_000;

/** The first time after `now` that `when` names. */
export function nextTime(when: When, now: EpochMs): EpochMs {
	if (when.kind === "every") return epochPlus(now, when.minutes * MINUTE);
	const today = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(when.zone).toPlainDate();
	// A week from today is the same weekday again: one of the eight days is always right.
	for (let ahead = 0; ahead <= 7; ahead += 1) {
		const day = today.add({ days: ahead });
		const weekday = WEEKDAYS[day.dayOfWeek - 1];
		if (weekday === undefined || !when.days.includes(weekday)) continue;
		const time = day.toZonedDateTime({ timeZone: when.zone, plainTime: when.at }).epochMilliseconds;
		if (time > now) return epochOf(time);
	}
	throw new Error("souliane.loops: a loop without a day");
}

/** `asked` with its zone: the server's where none is given; refused where nobody knows it. */
export function placedWhen(asked: WhenInput): When {
	if (asked.kind === "every") return asked;
	const zone = asked.zone ?? serverZone();
	if (!isZone(zone)) throw noSuchZone(zone);
	return { ...asked, zone };
}

function serverZone(): string {
	return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function isZone(name: string): boolean {
	try {
		return Temporal.Now.zonedDateTimeISO(name).timeZoneId !== "";
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		return false;
	}
}
