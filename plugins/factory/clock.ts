import type { EpochMs } from "@earendil-works/pi-roam/v1";

/** The machine's own time, with its zone: the text is written before anybody reads it. */
export function clock(at: EpochMs): string {
	const parts = { hour: "2-digit", minute: "2-digit", timeZoneName: "short" } as const;
	return new Intl.DateTimeFormat("en-GB", parts).format(new Date(at));
}
