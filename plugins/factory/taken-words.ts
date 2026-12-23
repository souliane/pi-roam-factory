// A step that was taken, in words: what it is called, why it was taken and by whom. A line's sheet and an agent in a chat
// say it the same way.

import type { FlowRow } from "./engine/flow.generated.ts";
import { STEP_WORDS } from "./names.ts";
import type { TakenStep } from "./step-history.ts";
import { pageTexts } from "./texts.ts";

const WHO = {
	person: "historyPerson",
	agent: "historyAgent",
	GitHub: "historyGitHub",
	factory: "historyFactory",
} as const satisfies Record<TakenStep["by"], string>;

/** The texts, in the reader's language on a page. */
export type StepTexts = {
	readonly word: (word: (typeof STEP_WORDS)[TakenStep["to"]]["name"] | (typeof WHO)[TakenStep["by"]]) => string;
	readonly and: typeof pageTexts.howAnd;
	readonly why: typeof pageTexts.historyWhy;
};

/** For an agent: as `en` says it. */
export const STEPS_IN_ENGLISH: StepTexts = {
	word: (word) => pageTexts[word],
	and: pageTexts.howAnd,
	why: pageTexts.historyWhy,
};

/** Why a step is taken, as a sentence begins. */
export function becauseOf({ when, only }: Pick<FlowRow, "when" | "only">, and: StepTexts["and"]): string {
	const begun = when.charAt(0).toUpperCase() + when.slice(1);
	return only === "" ? begun : and(begun, only);
}

/** The name of the step `taken` led to, and the sentence why. */
export function takenWords(taken: TakenStep, texts: StepTexts): { readonly step: string; readonly why: string } {
	return {
		step: texts.word(STEP_WORDS[taken.to].name),
		why: texts.why(becauseOf(taken, texts.and), texts.word(WHO[taken.by])),
	};
}
