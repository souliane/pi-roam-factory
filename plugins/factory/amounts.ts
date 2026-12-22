// Amounts in words: money, lengths of time and shares, as a reader's language writes them.

const HOUR = 60;
const DAY = 24 * HOUR;

/** Below this many, a share says how many of how many and no percentage: one more or less would change it too much. */
const FEW = 5;

export function dollars(amount: number, locale: string | undefined): string {
	return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(amount);
}

/** About how long `minutes` are, in the largest unit that still says something ("45 minutes", "3 hours", "4 days"). */
export function roughLength(minutes: number, locale: string | undefined): string {
	const [size, unit] = unitFor(minutes);
	return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(
		Math.round(minutes / size),
	);
}

/** The unit to say `minutes` in, with its size: a larger one from two of it on. */
function unitFor(minutes: number): readonly [size: number, unit: string] {
	if (minutes < 2 * HOUR) return [1, "minute"];
	return minutes < 2 * DAY ? [HOUR, "hour"] : [DAY, "day"];
}

/** The percentage of `hits` in `of`; `undefined`: too few for one. */
export function percentOf(hits: number, of: number, locale: string | undefined): string | undefined {
	return of < FEW ? undefined : new Intl.NumberFormat(locale, { style: "percent" }).format(hits / of);
}

/** The name of `month` (`2026-12`). */
export function monthName(month: string, locale: string | undefined): string {
	return new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`));
}
