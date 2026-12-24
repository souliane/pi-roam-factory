// The words for what the contract names: presets, loops, lanes and states.

import { withoutIds } from "../shared/without-ids.ts";
import type { Lane, WorkItem, WorkState } from "./contract.ts";
import type { StepName } from "./steps.ts";
import type { pageTexts } from "./texts.ts";

/** The texts without values. */
type Word = { [K in keyof typeof pageTexts]: (typeof pageTexts)[K] extends string ? K : never }[keyof typeof pageTexts];

type Named = { readonly name: Word; readonly line: Word };

const PRESET_WORDS: Readonly<Record<string, Named>> = {
	working: { name: "presetWorking", line: "presetWorkingLine" },
	reviews: { name: "presetReviews", line: "presetReviewsLine" },
	off: { name: "presetOff", line: "presetOffLine" },
};

/** A preset's name and line; `null` or one this version doesn't know: another mix. */
export function presetWords(preset: string | null): Named {
	return PRESET_WORDS[preset ?? ""] ?? { name: "presetOwn", line: "presetOwnLine" };
}

/** A loop's name, `undefined` for one this version doesn't know. */
export function loopName(loop: string): Word | undefined {
	return LOOP_NAMES[loop];
}

const LOOP_NAMES: Readonly<Record<string, Word>> = {
	code: "loopCode",
	review: "loopReview",
	ship: "loopShip",
};

/** What each line of the steps in the settings is called; a loop's step as its loop. */
export const SETTING_WORDS: Readonly<Record<StepName, Word>> = {
	default: "stepAll",
	code: "loopCode",
	review: "loopReview",
	ship: "loopShip",
};

/** Each lane's name, what it means, and what it says when empty. */
export const LANE_WORDS: Record<Exclude<Lane, "done">, Named & { readonly empty: Word }> = {
	you: { name: "laneYou", line: "laneYouLine", empty: "laneYouEmpty" },
	working: { name: "laneWorking", line: "laneWorkingLine", empty: "laneWorkingEmpty" },
	github: { name: "laneGithub", line: "laneGithubLine", empty: "laneGithubEmpty" },
};

/** Each step's name on "How it works", and what it means. */
export const STEP_WORDS: Record<WorkState, Named> = {
	found: { name: "stepFound", line: "stepFoundLine" },
	asked: { name: "stepAsked", line: "stepAskedLine" },
	building: { name: "stepBuilding", line: "stepBuildingLine" },
	built: { name: "stepBuilt", line: "stepBuiltLine" },
	proposed: { name: "stepProposed", line: "stepProposedLine" },
	reviewing: { name: "stepReviewing", line: "stepReviewingLine" },
	"second-look": { name: "stepSecondLook", line: "stepSecondLookLine" },
	findings: { name: "stepFindings", line: "stepFindingsLine" },
	fixing: { name: "stepFixing", line: "stepFixingLine" },
	ready: { name: "stepReady", line: "stepReadyLine" },
	"asked-to-merge": { name: "stepAskedToMerge", line: "stepAskedToMergeLine" },
	merging: { name: "stepMerging", line: "stepMergingLine" },
	merged: { name: "stepMerged", line: "stepMergedLine" },
	aside: { name: "stepAside", line: "stepAsideLine" },
	stuck: { name: "stepStuck", line: "stepStuckLine" },
	declined: { name: "stepDeclined", line: "stepDeclinedLine" },
	closed: { name: "stepClosed", line: "stepClosedLine" },
};

/** Why a line stands still, but for a full machine and a missing skill, whose words say it themselves. */
const WAIT_WORDS = {
	answer: "sessionAsks",
	place: "waitsPlace",
	taken: "waitsTaken",
	off: "waitsOff",
	setup: "waitsSetup",
	hold: "waitsHold",
} as const satisfies Record<Exclude<WorkItem["waits"], "busy" | "skills" | null>, Word>;

/** Why a line is where it is: what its session waits for, else the engine's own sentence. */
export function whyOf(
	{ waits, busy, note }: WorkItem,
	say: { readonly word: (word: Word) => string; readonly busy: (what: string) => string },
): string {
	if (waits === null) return withoutIds(note);
	if (waits === "skills") return busy ?? "";
	return waits === "busy" ? say.busy(busy ?? "") : say.word(WAIT_WORDS[waits]);
}
