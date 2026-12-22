// A factory as code: all that makes it what it is, apart from what belongs to one Pi alone (the machine, the folders)
// and what isn't said aloud (a sign-in is never known here). Export, import, "back to shipped" and a repository that
// holds a factory's files all speak in this shape. A value left out says nothing about it. Pure.

import { arr, bool, equal, lit, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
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
import { type OwnLoop, OwnLoopName, WEEKDAYS, When } from "./own-loops.ts";
import { SHIPPED, SHIPPED_MINUTES } from "./shipped.ts";

/** What the file's first lines say it is. */
export const FORMAT = "souliane.factory";
export const VERSION = 1;

/** A text lives in a file of its own, named from the folder of `factory.json`. */
const TextFile = str({ min: 4, max: 200, pattern: "^[A-Za-z0-9][A-Za-z0-9._/-]*\\.md$" });

const LoopFields = { on: opt(bool()), everyMinutes: opt(Minutes) };
const LoopFile = obj({ ...LoopFields, text: opt(union([TextFile, nul()])) });
const OwnFields = { name: OwnLoopName, on: opt(bool()), when: When, model: opt(ModelChoiceOrNull) };

const SettingsCode = obj({
	model: opt(ModelChoiceOrNull),
	agents: opt(AgentCount),
	tries: opt(Tries),
	merge: opt(MergeRule),
	label: opt(Label),
	keepDays: opt(KeepDays),
	privateWords: opt(PrivateWords),
});

/** `factory.json`. */
export const FactoryFile = obj({
	format: lit(FORMAT),
	version: lit(VERSION),
	settings: opt(SettingsCode),
	loops: opt(obj({ code: opt(LoopFile), review: opt(LoopFile), ship: opt(LoopFile) })),
	ownLoops: opt(arr(obj({ ...OwnFields, text: TextFile }), { max: 200 })),
	repositories: opt(arr(RepositoryName, { max: 1000 })),
});

/** `factory.json` (see `FactoryFile`). */
export type FactoryFile = Static<typeof FactoryFile>;

/** The settings in the code of a factory. */
export type SettingsCode = Static<typeof SettingsCode>;

/** A loop the engine knows. */
export type LoopName = (typeof LOOPS)[number];

/** A loop: `text: null` is the shipped one. */
export type LoopCode = { readonly on?: boolean; readonly everyMinutes?: number; readonly text?: string | null };

/** A loop of one's own, known by its name. */
export type OwnLoopCode = Omit<NonNullable<FactoryFile["ownLoops"]>[number], "text"> & { readonly text: string };

/** A factory as code (see the file's head). */
export type Code = {
	readonly settings: SettingsCode;
	readonly loops: Readonly<Partial<Record<LoopName, LoopCode>>>;
	/** Left out: nothing is said about them; an empty list says there are none. */
	readonly ownLoops?: readonly OwnLoopCode[];
	/** As with `ownLoops`. */
	readonly repositories?: readonly string[];
};

/** The part of a factory's state its code is made of. */
export type Now = {
	readonly settings: Settings;
	readonly loops: readonly Loop[];
	readonly ownLoops: readonly OwnLoop[];
	readonly repositories: readonly Repository[];
};

/** A factory as it is now, as code. */
export function codeOf({ settings: { location: _here, ...settings }, loops, ownLoops, repositories }: Now): Code {
	return {
		settings,
		loops: Object.fromEntries(
			loops.map(({ loop, on, everyMinutes, instruction, shipped }) => [
				loop,
				{ on, everyMinutes, text: shipped || isShippedText(loop, instruction) ? null : instruction },
			]),
		),
		ownLoops: ownLoops.map(({ name, on, when, model, instruction: text }) => ({ name, on, when, model, text })),
		repositories: repositories.map(({ repository }) => repository),
	};
}

/**
 * What is shipped. Nothing about what runs, which the presets are for, nor about what only a person can know: the
 * private words, the repositories, loops of one's own.
 */
export const SHIPPED_CODE: Code = {
	settings: SHIPPED,
	loops: Object.fromEntries(LOOPS.map((loop) => [loop, { everyMinutes: SHIPPED_MINUTES, text: null }])),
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
