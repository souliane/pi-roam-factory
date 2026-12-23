// One change of a factory, with the value before and after: what "Back to shipped" and a file that is read in are made
// of, so both show and do the same.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { LoopHands, LoopsHere, Loop as OwnLoop, LoopId as OwnLoopId, When } from "../loops/contract.ts";
import type { MayConfigure } from "./access.ts";
import type { CodeStepName, LoopName, OwnLoopCode, SettingsCode, StepCode } from "./code.ts";
import type { OfSkills } from "./code-skills.ts";

/** A setting a factory's code has. */
export type SettingName = keyof SettingsCode;

type Between<T> = { readonly from: T; readonly to: T };

type OfSetting = {
	[Name in SettingName]-?: { readonly kind: "setting"; readonly name: Name } & Between<
		Exclude<SettingsCode[Name], undefined>
	>;
}[SettingName];

type OfLoop = { readonly kind: "loop"; readonly loop: LoopName } & (
	| ({ readonly field: "on" } & Between<boolean>)
	| ({ readonly field: "everyMinutes" } & Between<number>)
	/** `null`: the shipped text. */
	| ({ readonly field: "text" } & Between<string | null>)
);

type StepFields = Required<StepCode>;

type OfStep = {
	[Field in keyof StepFields]: { readonly kind: "step"; readonly step: CodeStepName; readonly field: Field } & Between<
		StepFields[Field]
	>;
}[keyof StepFields];

type OfOwnLoop = { readonly kind: "own"; readonly name: string } & (
	| ({ readonly field: "on" } & Between<boolean>)
	| ({ readonly field: "when" } & Between<When>)
	| ({ readonly field: "text" } & Between<string>)
	| ({ readonly field: "model" } & Between<OwnLoop["model"]>)
);

/** One change (see the file's head). */
export type Change =
	| OfSetting
	| OfLoop
	| OfStep
	| OfOwnLoop
	| OfSkills
	| { readonly kind: "new-own"; readonly made: OwnLoopCode }
	| { readonly kind: "gone-own"; readonly name: string }
	| { readonly kind: "new-repository" | "gone-repository"; readonly repository: string };

/** The value `change` is about, the same for every change of it. */
export function keyOf(change: Change): string {
	switch (change.kind) {
		case "setting":
			return `settings.${change.name}`;
		case "loop":
			return `loops.${change.loop}.${change.field}`;
		case "step":
			return `steps.${change.step}.${change.field}`;
		case "own":
			return `ownLoops.${change.name}.${change.field}`;
		case "new-own":
			return `ownLoops.${change.made.name}`;
		case "gone-own":
			return `ownLoops.${change.name}`;
		case "new-repository":
		case "gone-repository":
			return `repositories.${change.repository.toLowerCase()}`;
		case "skill-set":
			return `skillSets.${change.repository.toLowerCase()}`;
		case "skill-order":
			return "skillOrder";
		case "skill-fits":
			return `skillFits.${change.skill}`;
	}
}

/** What makes changes: a factory held by a person who may configure it. */
const ACTS = [
	"changeSettings",
	"changeStep",
	"switchLoop",
	"changeLoop",
	"addRepository",
	"removeRepository",
	"addSkillSet",
	"removeSkillSet",
	"orderSkillSets",
	"changeSkillFits",
] as const;

/** What makes changes (see `ACTS`). */
export type Acts = {
	readonly [Name in (typeof ACTS)[number]]: (
		args: Parameters<MayConfigure[Name]>[0],
		ctx: Context,
	) => Promise<unknown>;
};

/** Whether who holds `factory` may make every change. */
export function mayMake<F extends object>(factory: F): factory is F & Acts {
	return ACTS.every((name) => name in factory && Reflect.get(factory, name) !== undefined);
}

/** Where a change is made: the factory, and the loops made beside it as they are. */
export type Place = { readonly may: Acts; readonly own: LoopsHere };

/** Makes `change`. */
export async function make(change: Change, { may, own }: Place, ctx: Context): Promise<void> {
	switch (change.kind) {
		case "setting":
			await may.changeSettings({ [change.name]: change.to }, ctx);
			return;
		case "loop":
			await changeLoop(change, may, ctx);
			return;
		case "step":
			await may.changeStep({ step: change.step, [change.field]: change.to }, ctx);
			return;
		case "own":
			await changeOwnLoop(change, idOf(change.name, own.loops), handsOn(own), ctx);
			return;
		case "skill-set":
		case "skill-order":
		case "skill-fits":
			await changeSkills(change, may, ctx);
			return;
		default:
			await changeList(change, { may, own }, ctx);
	}
}

/** Adds to a factory's own loops or its repositories, or takes away from them. */
async function changeList(
	change: Exclude<Change, OfSetting | OfLoop | OfStep | OfOwnLoop | OfSkills>,
	{ may, own }: Place,
	ctx: Context,
): Promise<void> {
	if (change.kind === "new-own") {
		const { text: instruction, ...made } = change.made;
		await handsOn(own).add({ ...made, instruction }, ctx);
	} else if (change.kind === "gone-own") await handsOn(own).remove(idOf(change.name, own.loops), ctx);
	else {
		const { kind, repository } = change;
		await (kind === "new-repository" ? may.addRepository : may.removeRepository)({ repository }, ctx);
	}
}

async function changeSkills(change: OfSkills, may: Acts, ctx: Context): Promise<void> {
	if (change.kind === "skill-fits")
		await may.changeSkillFits({ skill: change.skill, fits: change.to === null ? null : [...change.to] }, ctx);
	else if (change.kind === "skill-order") await may.orderSkillSets({ repositories: [...change.to] }, ctx);
	else if (change.to === null) await may.removeSkillSet({ repository: change.repository }, ctx);
	else await may.addSkillSet({ repository: change.repository, commit: change.to }, ctx);
}

async function changeLoop({ loop, field, to }: OfLoop, may: Acts, ctx: Context): Promise<void> {
	if (field === "on") await may.switchLoop({ loop, on: to }, ctx);
	else await may.changeLoop(field === "text" ? { loop, instruction: to } : { loop, everyMinutes: to }, ctx);
}

async function changeOwnLoop({ field, to }: OfOwnLoop, loop: OwnLoopId, hands: LoopHands, ctx: Context): Promise<void> {
	if (field === "on") await hands.switch(loop, to, ctx);
	else await hands.change(loop, { [field === "text" ? "instruction" : field]: to }, ctx);
}

function idOf(name: string, loops: readonly OwnLoop[]): OwnLoopId {
	const found = loops.find((loop) => loop.name === name);
	if (found === undefined) throw new Error(`The loop ${name} is gone.`);
	return found.loop;
}

function handsOn({ hands }: LoopsHere): LoopHands {
	if (hands === undefined) throw new Error("You may not change the loops here.");
	return hands;
}
