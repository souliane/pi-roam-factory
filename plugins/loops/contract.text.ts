// When a loop runs, in words: the same on a page and on a card made by the server, for another plugin's, too.

import { dayName, lengthInWords, timeInWords } from "../shared/when.ts";
import { WEEKDAYS, type When } from "./contract.ts";
import type { messages } from "./messages.ts";

/** The texts in one language: a page's reader's (`useMessages`), or the server's own. */
type TextsIn = {
	readonly t: ReturnType<typeof messages.in>;
	readonly locale: string | undefined;
	/** The reader's time zone. Only a page knows it: a text the server writes always names the zone. */
	readonly readerZone?: string | undefined;
};

/** `when` in words, with its time zone where it isn't the reader's. */
export function whenText(when: When, { t, locale, readerZone }: TextsIn): string {
	if (when.kind === "every") return t("every", lengthInWords(when.minutes, locale));
	const time = timeInWords(when.at, locale);
	const picked = WEEKDAYS.flatMap((day, index) => (when.days.includes(day) ? [index] : []));
	const words = daysText(picked, time, { t, locale });
	return when.zone === readerZone ? words : t("inZone", words, when.zone);
}

function daysText(picked: readonly number[], time: string, { t, locale }: TextsIn): string {
	if (picked.length === WEEKDAYS.length) return t("everyDayAt", time);
	if (picked.join() === "0,1,2,3,4") return t("weekdaysAt", time);
	const names = picked.map((index) => dayName(index, "long", locale));
	return t("daysAt", new Intl.ListFormat(locale).format(names), time);
}
