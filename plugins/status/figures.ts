// What the machine and the AI allowance say in the line, and which of their figures are tight; and what of all parts is
// said where there is little room. Pure.

import type { Allowance, AllowanceProblem, Login, Room } from "./contract.ts";
import type { Figure, Tone } from "./contract.web.ts";

const LOAD_TIGHT = 1;
const SHARE_TIGHT = 0.85;
const LEFT_TIGHT = 0.1;

/** What was written longer ago tells nothing about now. */
const ALLOWANCE_OLD_MS = 30 * 60_000;

/** How many figures a narrow screen shows. */
const NARROW = 2;

/** The figures for a narrow screen: those that matter most now, else the last one. */
export function mostUrgent(figures: readonly Figure[]): readonly Figure[] {
	const backwards = figures.toReversed();
	const urgent = [
		...backwards.filter(({ tone }) => tone === "wrong"),
		...backwards.filter(({ tone }) => tone === "tight"),
	];
	return urgent.length > 0 ? urgent.slice(0, NARROW) : backwards.slice(0, 1);
}

/** How each figure of a machine stands. */
export function roomTones({ load, processors, memory, disk }: Room) {
	const tight = (share: number | null): Tone => (share !== null && share >= SHARE_TIGHT ? "tight" : "calm");
	const isBusy = load !== null && processors !== null && load / processors > LOAD_TIGHT;
	return { load: isBusy ? "tight" : "calm", memory: tight(memory), disk: tight(disk) } as const;
}

/** Why an allowance isn't known at `now`; `old`: it was written too long ago. `null`: it is known. */
export function whyUnknown({ at, problem }: Allowance, now: number): AllowanceProblem | "old" | null {
	if (problem !== null) return problem;
	return at === null || now - at > ALLOWANCE_OLD_MS ? "old" : null;
}

/** How what is left stands. */
export function leftTone(left: number): Tone {
	if (left <= 0) return "wrong";
	return left <= LEFT_TIGHT ? "tight" : "calm";
}

/** What is left over all sign-ins, and when the next of those that were used begins anew. */
export function leftOver(logins: readonly Login[]): { readonly left: number; readonly backAt: number | null } | null {
	const known = logins.flatMap(({ left, backAt }) => (left === null ? [] : [{ left, backAt }]));
	if (known.length === 0) return null;
	const times = known.flatMap(({ left, backAt }) => (left < 1 && backAt !== null ? [backAt] : []));
	return {
		left: known.reduce((sum, each) => sum + each.left, 0) / known.length,
		backAt: times.length === 0 ? null : Math.min(...times),
	};
}
