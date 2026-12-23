/** The pause after so many failures in a row, in milliseconds: a minute, then twice that each time, at most an hour. */
export function pauseAfter(failures: number): number {
	return Math.min(60, 2 ** (failures - 1)) * 60_000;
}
