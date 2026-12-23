// The line's figures in words. Its times are short, since the line is: "14:00" today, "Mon 10:00" later.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { Allowance, Room } from "./contract.ts";
import type { Figure } from "./contract.web.ts";
import { leftOver, leftTone, roomTones, whyUnknown } from "./figures.ts";
import type { messages } from "./messages.ts";

/** What puts something into words: the texts, the reader's language, and the time it is. */
export type Say = {
	readonly t: Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
	readonly locale: string | undefined;
	readonly now: number;
};

/** What the machine says in the line. */
export function roomFigures(room: Room | null, { t, locale }: Say): readonly Figure[] {
	if (room === null) return [];
	const { load, memory, disk, away } = room;
	const tones = roomTones(room);
	return [
		...(load === null ? [] : [{ key: "load", tone: tones.load, words: t("load", loadInWords(load, locale)) }]),
		...(memory === null
			? []
			: [{ key: "memory", tone: tones.memory, words: t("memory", shareInWords(memory, locale)) }]),
		...(disk === null ? [] : [{ key: "disk", tone: tones.disk, words: t("disk", shareInWords(disk, locale)) }]),
		...(away ? [{ key: "away", tone: "wrong", words: t("away") } as const] : []),
	];
}

/** What the allowance says in the line. */
export function allowanceFigures(allowance: Allowance | null, say: Say): readonly Figure[] {
	if (allowance === null) return [];
	const over = whyUnknown(allowance, say.now) === null ? leftOver(allowance.logins) : null;
	if (over === null) return [{ key: "ai", tone: "calm", words: say.t("aiUnknown") }];
	return [{ key: "ai", tone: leftTone(over.left), words: leftWords(over, allowance.logins.length, say) }];
}

function leftWords(
	{ left, backAt }: NonNullable<ReturnType<typeof leftOver>>,
	logins: number,
	{ t, locale, now }: Say,
): string {
	const share = leftInWords(left, locale);
	if (backAt === null) return t("ai", share);
	return t(logins === 1 ? "aiUntil" : "aiMore", share, shortTime(backAt, now, locale));
}

/** A share as whole per cent. */
export function shareInWords(share: number, locale: string | undefined): string {
	return new Intl.NumberFormat(locale, { style: "percent" }).format(share);
}

/** What is left, rounded down: the last bit of an allowance is never told as more than it is. */
export function leftInWords(left: number, locale: string | undefined): string {
	return shareInWords(Math.floor(left * 100 + 1e-6) / 100, locale);
}

/** A load with one digit after the point. */
export function loadInWords(load: number, locale: string | undefined): string {
	return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(load);
}

/** `at` by the clock, with the short day of the week unless it is today. */
export function shortTime(at: number, now: number, locale: string | undefined): string {
	const isToday = new Date(at).toDateString() === new Date(now).toDateString();
	return new Intl.DateTimeFormat(locale, {
		...(isToday ? {} : { weekday: "short" }),
		hour: "numeric",
		minute: "2-digit",
	}).format(at);
}
