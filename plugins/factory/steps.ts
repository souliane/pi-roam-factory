// The steps of a piece of work that an agent does, and what a person may set for each: the model, how hard it thinks, how
// long it may take, how often it is tried and which skills it reads. Data only, with the one place that says what holds.

import {
	arr,
	type Brand,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { type ModelChoice, ThinkingLevel } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import type { Task } from "./engine/shapes.ts";

/** The steps in the order to show them; `default` holds for each of the others where it says nothing itself. */
export const STEPS = ["default", "code", "review", "ship"] as const;

/** A step (see `STEPS`). */
export const StepName = oneOf(...STEPS);

/** A step (see `STEPS`). */
export type StepName = Static<typeof StepName>;

/** A skill by its name, as its set has it. */
export type SkillName = Brand<string, "souliane.factory.skill">;
export const SkillName = str<SkillName>({ min: 1, max: 200 });

const StepModel = obj({ provider: str<ProviderId>({ max: 200 }), model: str<ModelId>({ max: 200 }) });
const Limit = int({ min: 5, max: 1440 });
const Skills = arr(SkillName, { max: 100 });

/** How many minutes a session may work when nobody said otherwise. */
export const SESSION_MINUTES = 240;

/** What is set for a step; `null`: as in `default`, and there: nothing was chosen. */
export const StepSettings = obj({
	step: StepName,
	/** `null` in `default`: the model a new session here starts with. */
	model: union([StepModel, nul()]),
	thinking: union([ThinkingLevel, nul()]),
	/** How long its session may work at most. */
	minutes: union([Limit, nul()]),
	/** The skills its agent reads, in this order. */
	skills: union([Skills, nul()]),
});

/** What is set for a step (see `StepSettings`). */
export type StepSettings = Static<typeof StepSettings>;

/** A change of a step's fields, each as in `StepChange`. */
export const STEP_FIELDS = {
	step: StepName,
	model: opt(union([StepModel, nul()])),
	thinking: opt(union([ThinkingLevel, nul()])),
	minutes: opt(union([Limit, nul()])),
	skills: opt(union([Skills, nul()])),
};

/** A change of a step: each field given replaces its own, `null` takes it back; each left out is kept. */
export const StepChange = obj(STEP_FIELDS);

/** A change of a step (see `StepChange`). */
export type StepChange = Static<typeof StepChange>;

/** The state a factory has for them, and the method that changes it. */
export const stepState = {
	/** One of each step, in the order of `STEPS`. */
	steps: arr(StepSettings),
};
export const stepMethods = { changeStep: method(StepChange) };

/** What holds for a step once the empty places are filled. */
export type StepInEffect = {
	/** `null`: the model a new session here starts with. */
	readonly model: ModelChoice | null;
	readonly minutes: number;
	readonly skills: readonly SkillName[];
};

/** Where a step looks for what it says nothing of itself, one after the other. */
const LOOKS_AT: Readonly<Record<Task, readonly StepName[]>> = {
	code: ["code", "default"],
	review: ["review", "default"],
	second: ["review", "default"],
	ship: ["ship", "default"],
};

/** The one place that says what holds for a session of `task`: else the shipped value. */
export function inEffect(steps: readonly StepSettings[], task: Task): StepInEffect {
	const said = LOOKS_AT[task].flatMap((step) => steps.filter((each) => each.step === step));
	const first = <Field extends keyof StepSettings>(field: Field) =>
		said.find((each) => each[field] !== null)?.[field] ?? null;
	const model = first("model");
	return {
		model: model === null ? null : { ...model, thinking: first("thinking") ?? "medium" },
		minutes: first("minutes") ?? SESSION_MINUTES,
		skills: first("skills") ?? [],
	};
}
