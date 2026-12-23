// A factory as code: all that makes it what it is, apart from what belongs to one Pi alone (the machine, the folders)
// and what isn't said aloud (a sign-in is never known here). Export, import, "back to shipped" and a repository that
// holds a factory's files all speak in this shape. A value left out says nothing about it. Pure.

import { arr, bool, equal, lit, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { type Loop as OwnLoop, LoopName as OwnLoopName, WEEKDAYS, When } from "../loops/contract.ts";
import { type FitsCode, type SetCode, SKILL_FIELDS, setsCode } from "./code-skills.ts";
import {
	AgentCount,
	KeepDays,
	Label,
	LOOPS,
	type Loop,
	MergeRule,
	Minutes,
	PrivateWords,
	type Repository,
	RepositoryName,
	type Settings,
	Tries,
} from "./contract.ts";
import { INSTRUCTIONS } from "./instructions.generated.ts";
import { SHIPPED, SHIPPED_MINUTES } from "./shipped.ts";
import type { SkillSet } from "./skill-sync.ts";
import { STEP_FIELDS, type StepName, type StepSettings } from "./steps.ts";

/** What the file's first lines say it is. */
export const FORMAT = "souliane.factory";
export const VERSION = 1;

/** A text lives in a file of its own, named from the folder of `factory.json`. */
const TextFile = str({ min: 4, max: 200, pattern: "^[A-Za-z0-9][A-Za-z0-9._/-]*\\.md$" });

const LoopFields = { on: opt(bool()), everyMinutes: opt(Minutes) };
const LoopFile = obj({ ...LoopFields, text: opt(union([TextFile, nul()])) });
const OwnFields = { name: OwnLoopName, on: opt(bool()), when: When, model: opt(ModelChoiceOrNull) };

/** The steps a factory's code speaks of: those that an agent does today, and what holds for all of them. */
export const CODE_STEPS = ["default", "check", "code", "review", "ship"] as const satisfies readonly StepName[];

/** A step in a factory's code (see `CODE_STEPS`). */
export type CodeStepName = (typeof CODE_STEPS)[number];

/** Only what a session really goes by: a field in a file people keep can't be taken back. */
const { model, thinking, minutes, skills } = STEP_FIELDS;
const StepFile = obj({ model, thinking, minutes, skills });
const StepsCode = obj({
	/** The model of every step, and its tries, are settings. */
	default: opt(obj({ minutes, skills })),
	check: opt(StepFile),
	code: opt(StepFile),
	review: opt(StepFile),
	ship: opt(StepFile),
});

const SettingsCode = obj({
	model: opt(ModelChoiceOrNull),
	agents: opt(AgentCount),
	tries: opt(Tries),
	merge: opt(MergeRule),
	check: opt(bool()),
	label: opt(Label),
	keepDays: opt(KeepDays),
	privateWords: opt(PrivateWords),
	chatsHandOver: opt(bool()),
});

/** `factory.json`. */
export const FactoryFile = obj({
	format: lit(FORMAT),
	version: lit(VERSION),
	settings: opt(SettingsCode),
	steps: opt(StepsCode),
	loops: opt(obj({ code: opt(LoopFile), review: opt(LoopFile), ship: opt(LoopFile) })),
	ownLoops: opt(arr(obj({ ...OwnFields, text: TextFile }), { max: 200 })),
	repositories: opt(arr(RepositoryName, { max: 1000 })),
	skillSets: opt(SKILL_FIELDS.sets),
	skillFits: opt(SKILL_FIELDS.fits),
});

/** `factory.json` (see `FactoryFile`). */
export type FactoryFile = Static<typeof FactoryFile>;

/** The settings in the code of a factory. */
export type SettingsCode = Static<typeof SettingsCode>;

/** What is set for a step; `null`: as for every step. */
export type StepCode = Partial<Pick<StepSettings, "model" | "thinking" | "minutes" | "skills">>;

/** A loop the engine knows. */
export type LoopName = (typeof LOOPS)[number];

/** A loop: `text: null` is the shipped one. */
export type LoopCode = { readonly on?: boolean; readonly everyMinutes?: number; readonly text?: string | null };

/** A loop of one's own, known by its name. */
export type OwnLoopCode = Omit<NonNullable<FactoryFile["ownLoops"]>[number], "text"> & { readonly text: string };

/** A factory as code (see the file's head). */
export type Code = {
	readonly settings: SettingsCode;
	readonly steps?: Readonly<Partial<Record<CodeStepName, StepCode>>>;
	readonly loops: Readonly<Partial<Record<LoopName, LoopCode>>>;
	/** Left out: nothing is said about them; an empty list says there are none. */
	readonly ownLoops?: readonly OwnLoopCode[];
	/** As with `ownLoops`. */
	readonly repositories?: readonly string[];
	/** As with `ownLoops`, in the order in which they count. */
	readonly skillSets?: readonly SetCode[];
	/** As with `ownLoops`. */
	readonly skillFits?: readonly FitsCode[];
};

/** The part of a factory's state its code is made of. */
export type Now = {
	readonly settings: Settings;
	readonly steps: readonly StepSettings[];
	readonly loops: readonly Loop[];
	readonly ownLoops: readonly OwnLoop[];
	readonly repositories: readonly Repository[];
	readonly skillSets: readonly SkillSet[];
	readonly skillFits: readonly FitsCode[];
};

/** A factory as it is now, as code. */
export function codeOf({
	settings: { location: _here, ...settings },
	steps,
	loops,
	ownLoops,
	repositories,
	skillSets,
	skillFits,
}: Now): Code {
	return {
		settings,
		steps: stepsWith((name) => steps.find(({ step }) => step === name)),
		loops: Object.fromEntries(
			loops.map(({ loop, on, everyMinutes, instruction, shipped }) => [
				loop,
				{ on, everyMinutes, text: shipped || isShippedText(loop, instruction) ? null : instruction },
			]),
		),
		ownLoops: ownLoops.map(({ name, on, when, model, instruction: text }) => ({ name, on, when, model, text })),
		repositories: repositories.map(({ repository }) => repository),
		skillSets: setsCode(skillSets),
		skillFits,
	};
}

/** The steps with what `set` says of each; a step it doesn't know has nothing set. */
function stepsWith(set: (step: CodeStepName) => StepSettings | undefined): Code["steps"] {
	return Object.fromEntries(
		CODE_STEPS.map((step) => {
			const { model = null, thinking = null, minutes = null, skills = null } = set(step) ?? {};
			return [step, step === "default" ? { minutes, skills } : { model, thinking, minutes, skills }];
		}),
	);
}

/**
 * What is shipped. Nothing about what runs, which the presets are for, nor about what only a person can know: the
 * private words, the repositories, loops of one's own, the sets of skills.
 */
export const SHIPPED_CODE: Code = {
	settings: SHIPPED,
	steps: stepsWith(() => undefined),
	loops: Object.fromEntries(LOOPS.map((loop) => [loop, { everyMinutes: SHIPPED_MINUTES, text: null }])),
	skillFits: [],
};

/** The shipped text of `loop`. */
export function shippedText(loop: string): string {
	return INSTRUCTIONS[loop] ?? "";
}

/** Whether `text` is the one shipped for `loop`. A file ends with a line's end, a text that was typed doesn't. */
function isShippedText(loop: string, text: string): boolean {
	return sameText(text, shippedText(loop));
}

/** Whether two texts say the same, whatever ends them. */
export function sameText(a: string, b: string): boolean {
	return a.trimEnd() === b.trimEnd();
}

/** Whether two times are the same, in whatever order their days are named. */
export function sameWhen(a: When, b: When): boolean {
	return equal(inOrder(a), inOrder(b));
}

function inOrder(when: When): When {
	return when.kind === "every" ? when : { ...when, days: WEEKDAYS.filter((day) => when.days.includes(day)) };
}
