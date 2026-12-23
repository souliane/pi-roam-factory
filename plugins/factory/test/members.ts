// The members of the kind, for whoever plays its server. TypeScript compares both lists with the contract: a member that
// is new there has to stand here.

import type { Reference } from "@earendil-works/pi-roam/v1";
import type { FactoryKind } from "../contract.ts";

type Held = Required<Reference<typeof FactoryKind.contract>>;
type Method = {
	[Name in keyof Held]: Held[Name] extends (...args: never) => Promise<unknown> ? Name : never;
}[keyof Held];
/** What Pi itself gives each held thing beside the kind's own. */
type OfEveryThing = "state" | "granted" | "name";
type Told = {
	[Name in keyof Held]: Held[Name] extends { readonly value: unknown } ? Name : never;
}[keyof Held];

/** Every value the kind tells, by its name. */
export type EveryValue = Readonly<Record<Exclude<Told, OfEveryThing>, unknown>>;

/** What each method answers: nothing, or something of its own. */
const ANSWERS = {
	choosePreset: "nothing",
	switchLoop: "nothing",
	runNow: "nothing",
	checkRepository: "nothing",
	findRepositories: "nothing",
	closeTicket: "nothing",
	addRepository: "nothing",
	removeRepository: "nothing",
	changeRepository: "nothing",
	changeLoop: "nothing",
	changeStep: "nothing",
	followCode: "nothing",
	lookAtCode: "nothing",
	proposeCode: "nothing",
	leaveBefore: "nothing",
	addSkillSet: "nothing",
	removeSkillSet: "nothing",
	lookAtSkillSet: "nothing",
	orderSkillSets: "nothing",
	takeNewerSkills: "nothing",
	changeSkillFits: "nothing",
	tryAgain: "nothing",
	stop: "nothing",
	status: "something",
	work: "something",
	picture: "something",
	createTicket: "something",
	changeSettings: "something",
} as const satisfies Readonly<Record<Method, "nothing" | "something">>;

type Plain = { [Name in Method]: (typeof ANSWERS)[Name] extends "nothing" ? Name : never }[Method];

export const METHODS = Object.keys(ANSWERS) as readonly Method[];
/** Those that answer nothing. */
export const PLAIN_METHODS = METHODS.filter((name): name is Plain => ANSWERS[name] === "nothing");
