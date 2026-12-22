// An own loop as a person is writing it: from a loop, from a template or empty, and back to what is sent.

import type { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { NewOwnLoop, OwnLoop, OwnLoopChange, Weekday, WhenInput } from "./own-loops.ts";
import { WEEKDAYS } from "./own-loops.ts";

export type Draft = {
	readonly name: string;
	readonly instruction: string;
	readonly kind: "days" | "every";
	readonly days: readonly Weekday[];
	/** `07:00`; `""`: none chosen. */
	readonly at: string;
	/** `""`: the server's. */
	readonly zone: string;
	readonly minutes: number;
	readonly location: Location | null;
	readonly model: ModelChoice | null;
};

const WORKDAYS: readonly Weekday[] = WEEKDAYS.slice(0, 5);

export const EMPTY: Draft = {
	name: "",
	instruction: "",
	kind: "days",
	days: WORKDAYS,
	at: "07:00",
	zone: "",
	minutes: 60,
	location: null,
	model: null,
};

/** `loop` as it is, to be changed. */
export function draftOf({ name, instruction, when, location, model }: OwnLoop): Draft {
	const same = { ...EMPTY, name, instruction, location, model };
	return when.kind === "every"
		? { ...same, kind: "every", minutes: when.minutes }
		: { ...same, kind: "days", days: when.days, at: when.at, zone: when.zone };
}

/** What `draft` still lacks, by the text that says so; `undefined`: nothing. */
export function lacks({ name, instruction, kind, days, at }: Draft) {
	if (name.trim() === "") return "ownMissingName";
	if (instruction.trim() === "") return "ownMissingText";
	if (instruction.length > 20_000) return "instructionInvalid";
	if (kind === "days" && days.length === 0) return "ownMissingDays";
	if (kind === "days" && at === "") return "ownMissingTime";
	return undefined;
}

function whenOf({ kind, days, at, zone, minutes }: Draft): WhenInput {
	if (kind === "every") return { kind: "every", minutes };
	const inOrder = WEEKDAYS.filter((day) => days.includes(day));
	return { kind: "days", days: inOrder, at, ...(zone === "" ? {} : { zone }) };
}

/** `draft` as a new loop. */
export function newLoop(draft: Draft): NewOwnLoop {
	const { location, model } = draft;
	return {
		name: draft.name.trim(),
		instruction: draft.instruction.trim(),
		when: whenOf(draft),
		...(location === null ? {} : { location }),
		...(model === null ? {} : { model }),
	};
}

/** What `draft` changes in `loop`: only the fields that differ. */
export function changeOf(draft: Draft, loop: OwnLoop): OwnLoopChange {
	const before = draftOf(loop);
	const name = draft.name.trim();
	const instruction = draft.instruction.trim();
	const when = whenOf(draft);
	return {
		...(name === before.name ? {} : { name }),
		...(instruction === before.instruction.trim() ? {} : { instruction }),
		...(same(when, whenOf(before)) ? {} : { when }),
		...(same(draft.location, before.location) ? {} : { location: draft.location }),
		...(same(draft.model, before.model) ? {} : { model: draft.model }),
	};
}

/** Whether two plain values hold the same. */
function same(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
