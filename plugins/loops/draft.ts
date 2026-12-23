// A loop as a person is writing it: from a loop, from a template or empty, and back to what is sent.

import { equal } from "@earendil-works/pi-roam/v1";
import type { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { deviceZone } from "../shared/when.ts";
import type { Loop, LoopChange, NewLoop, Weekday, WhenInput } from "./contract.ts";
import { WEEKDAYS } from "./contract.ts";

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

/** What a person has written and not saved, and the loop as it was when they began. */
export type Unsaved = { readonly draft: Draft; readonly before: Draft };

const WORKDAYS: readonly Weekday[] = WEEKDAYS.slice(0, 5);

/** A loop nobody wrote yet, at a time of the reader's own zone. */
export const EMPTY: Draft = {
	name: "",
	instruction: "",
	kind: "days",
	days: WORKDAYS,
	at: "07:00",
	zone: deviceZone(),
	minutes: 60,
	location: null,
	model: null,
};

/** `loop` as it is, to be changed. */
export function draftOf({ name, instruction, when, location, model }: Loop): Draft {
	const same = { ...EMPTY, name, instruction, location, model };
	return when.kind === "every"
		? { ...same, kind: "every", minutes: when.minutes }
		: { ...same, kind: "days", days: when.days, at: when.at, zone: when.zone };
}

/** What `draft` still lacks, by the text that says so; `undefined`: nothing. */
export function lacks({ name, instruction, kind, days, at }: Draft) {
	if (name.trim() === "") return "missingName";
	if (instruction.trim() === "") return "missingText";
	if (instruction.length > 20_000) return "instructionInvalid";
	if (kind === "days" && days.length === 0) return "missingDays";
	if (kind === "days" && at === "") return "missingTime";
	return undefined;
}

function whenOf({ kind, days, at, zone, minutes }: Draft): WhenInput {
	if (kind === "every") return { kind: "every", minutes };
	const inOrder = WEEKDAYS.filter((day) => days.includes(day));
	return { kind: "days", days: inOrder, at, ...(zone === "" ? {} : { zone }) };
}

/** `draft` as a new loop. */
export function newLoop(draft: Draft): NewLoop {
	const { location, model } = draft;
	return {
		name: draft.name.trim(),
		instruction: draft.instruction.trim(),
		when: whenOf(draft),
		...(location === null ? {} : { location }),
		...(model === null ? {} : { model }),
	};
}

/** What the person changed: a field they left alone isn't sent, whatever somebody else made of it meanwhile. */
export function changeOf({ draft, before }: Unsaved): LoopChange {
	const name = draft.name.trim();
	const instruction = draft.instruction.trim();
	const when = whenOf(draft);
	return {
		...(name === before.name ? {} : { name }),
		...(instruction === before.instruction.trim() ? {} : { instruction }),
		...(equal(when, whenOf(before)) ? {} : { when }),
		...(equal(draft.location, before.location) ? {} : { location: draft.location }),
		...(equal(draft.model, before.model) ? {} : { model: draft.model }),
	};
}
