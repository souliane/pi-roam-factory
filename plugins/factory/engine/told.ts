// What a review says to the owner alone, and how long that holds.

import { anAgentMaySettleItsChecks, type Case, itPassedOnce, verdictOf } from "./case.ts";
import { DONE, type Finding, type Item, privateFindings, type State, type Step, type Verdict } from "./shapes.ts";
import { doubted, explained } from "./weakened.ts";

/** Each review says anew what isn't for the public. Until the next one, what the last one said stays. */
export function toldAfter(
	to: State,
	about: Case,
	toDo: string | undefined,
): Pick<Item, "secret" | "told" | "forPerson" | "weakened"> {
	const weakened = weakenedAfter(about);
	if (DONE.includes(to)) return { secret: null, told: null, forPerson: null, weakened };
	const { state, secret, told, forPerson } = about.item;
	const verdict = verdictOf(about);
	// What the first review said still holds after the second look.
	const before = state === "second-look" ? [told, forPerson] : [null, null];
	if (verdict !== null)
		return {
			weakened,
			secret: textOfPrivate(verdict, true),
			told: joined(before[0], textOfPrivate(verdict, false)),
			forPerson: joined(
				before[1],
				textOf(verdict.findings.filter(({ isForPerson, isPrivate }) => isForPerson && !isPrivate)),
				toDo,
			),
		};
	return { weakened, secret, told: to === "found" && !itPassedOnce(about) ? null : told, forPerson };
}

/**
 * Where a second look finds that nothing is checked less, that is settled, and no person is asked. Else they are told why.
 * Where no second agent has a say, the review's reason stands with each, for the card.
 */
function weakenedAfter(about: Case): readonly string[] {
	const { weakened, state } = about.item;
	const { checks = [], reasons = [] } = verdictOf(about) ?? {};
	if (checks.length === 0) {
		// Once: the review's run is still at hand for the steps that follow in the same look.
		if (state !== "reviewing" || anAgentMaySettleItsChecks(about)) return weakened;
		return weakened.map((each, i) => (reasons[i] ? explained(each, reasons[i]) : each));
	}
	if (!checks.some(({ isLess }) => isLess)) return [];
	return weakened.map((each, i) => (checks[i]?.isLess ? doubted(each, checks[i].why) : each));
}

/**
 * In a public repository GitHub gets none of it, so it stands with the step in which the review ended. So does what a
 * second look settled in a person's place.
 */
export function foundUnderSteps(about: Case): Pick<Step, "found"> {
	const verdict = verdictOf(about);
	const found = about.isPublic ? (verdict?.findings ?? []).map(asText) : [];
	const settled = (verdict?.checks ?? []).map(({ why }, i) => `${about.item.weakened[i] ?? ""} ${why}`);
	return found.length + settled.length === 0 ? {} : { found: [...found, ...settled] };
}

function joined(...texts: readonly (string | null | undefined)[]): string | null {
	return texts.filter(Boolean).join("\n\n") || null;
}

function textOfPrivate(verdict: Verdict, blocking: boolean): string | null {
	return textOf(privateFindings(verdict).filter((finding) => finding.blocking === blocking));
}

function textOf(findings: readonly Finding[]): string | null {
	return findings.length === 0 ? null : findings.map(asText).join("\n\n");
}

function asText({ file, line, text }: Finding): string {
	return [[file, line].filter(Boolean).join(":"), text].filter(Boolean).join(": ");
}
