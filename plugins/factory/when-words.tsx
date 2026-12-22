// When a loop of one's own runs, in words.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { WEEKDAYS, type When } from "./own-loops.ts";
import { dayName, deviceZone, lengthInWords, timeInWords } from "./when.ts";

/** `when` in words, with its time zone where it isn't the reader's. */
export function WhenWords({ when }: { readonly when: When }) {
	const { t, locale } = useMessages(messages);
	if (when.kind === "every") return t("every", lengthInWords(when.minutes, locale));
	const time = timeInWords(when.at, locale);
	const picked = WEEKDAYS.flatMap((day, index) => (when.days.includes(day) ? [index] : []));
	const inWords = () => {
		if (picked.length === 7) return t("everyDayAt", time);
		if (picked.join() === "0,1,2,3,4") return t("weekdaysAt", time);
		const names = picked.map((index) => dayName(index, "long", locale));
		return t("daysAt", new Intl.ListFormat(locale).format(names), time);
	};
	const words = inWords();
	return when.zone === deviceZone() ? words : t("inZone", words, when.zone);
}
