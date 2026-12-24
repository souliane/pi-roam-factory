// What a review says to the owner alone, and how long that holds.

import { type Case, itPassedOnce, verdictOf } from "./case.ts";
import { DONE, type Finding, type Item, privateFindings, type State, type Step, type Verdict } from "./shapes.ts";

/** Each review says anew what isn't for the public. Until the next one, what the last one said stays. */
export function toldAfter(
	to: State,
	about: Case,
	toDo: string | undefined,
): Pick<Item, "secret" | "told" | "forPerson"> {
	if (DONE.includes(to)) return { secret: null, told: null, forPerson: null };
	const { state, secret, told, forPerson } = about.item;
	const verdict = verdictOf(about);
	// What the first review said still holds after the second look.
	const before = state === "second-look" ? [told, forPerson] : [null, null];
	if (verdict !== null)
		return {
			secret: textOfPrivate(verdict, true),
			told: joined(before[0], textOfPrivate(verdict, false)),
			forPerson: joined(
				before[1],
				textOf(verdict.findings.filter(({ isForPerson, isPrivate }) => isForPerson && !isPrivate)),
				toDo,
			),
		};
	return { secret, told: to === "found" && !itPassedOnce(about) ? null : told, forPerson };
}

/** In a public repository GitHub gets none of it, so it stands with the step in which the review ended. */
export function foundUnderSteps(about: Case): Pick<Step, "found"> {
	const found = about.isPublic ? (verdictOf(about)?.findings ?? []) : [];
	return found.length === 0 ? {} : { found: found.map(asText) };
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
