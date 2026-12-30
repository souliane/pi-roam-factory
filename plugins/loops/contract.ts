// The contract of loops people make: an instruction that runs in a new session at its times and hands in a text, such as
// a morning press review. A list of them (`LoopsKind`) is a thing in any place of Pi. Data only: every facet imports it,
// and so may another plugin.
//
// `When` is what starts a loop. A second way, something that happened elsewhere, is one more `kind` in it.

import {
	arr,
	type Brand,
	bool,
	type Context,
	EpochMs,
	editor,
	type IdOf,
	int,
	invalid,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import { LocationOrNull, ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { loopsPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The first line of an issue that a loop opens by itself, so that nobody takes it for a person's order. */
export const OPENED_BY_A_LOOP =
	"A loop opened this issue, and no person has read it. Check first whether it is so; if it isn't, there is nothing to do.";

/** The days of a week, in the order a page shows them. */
export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** A day of the week (see `WEEKDAYS`). */
export const Weekday = oneOf(...WEEKDAYS);

/** A day of the week (see `WEEKDAYS`). */
export type Weekday = Static<typeof Weekday>;

/** A time of day, `07:00`. */
const TimeOfDay = str({ min: 5, max: 5, pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" });

/** A time zone by its name, such as `Europe/Vienna`. */
const TimeZone = str({ min: 1, max: 100 });

const Every = obj({ kind: lit("every"), minutes: int({ min: 5, max: 10_080 }) });
const Days = arr(Weekday, { min: 1, max: 7 });

/** When a loop runs: every so many minutes, or on days of the week at a time of day in `zone`. */
export const When = union([Every, obj({ kind: lit("days"), days: Days, at: TimeOfDay, zone: TimeZone })]);

/** When a loop runs (see `When`). */
export type When = Static<typeof When>;

/** `When` as a page sends it; `zone` left out: the server's. */
export const WhenInput = union([Every, obj({ kind: lit("days"), days: Days, at: TimeOfDay, zone: opt(TimeZone) })]);

/** `When` as a page sends it (see `WhenInput`). */
export type WhenInput = Static<typeof WhenInput>;

/** A loop's id. */
export type LoopId = Brand<string, "souliane.loops.loop">;
export const LoopId = str<LoopId>();

/** What a run handed in. */
const LoopResult = obj({
	at: EpochMs,
	title: str(),
	/** Its text; `null`: it said that nothing is new. */
	document: union([DocumentId, nul()]),
});

/** A loop somebody made. */
export const Loop = obj({
	loop: LoopId,
	name: str(),
	on: bool(),
	when: When,
	instruction: str(),
	/** The machine and folder its sessions work in; `null`: where a new session here starts. */
	location: LocationOrNull,
	/** `null`: the model a new session here starts with. */
	model: ModelChoiceOrNull,
	running: bool(),
	/** Whether the run under way waits for a person's answer in its session. When its next time comes, it is ended. */
	waits: bool(),
	/** The session of the run under way, else of the last one; `null`: none yet. */
	session: union([SessionId, nul()]),
	/** When its last run ended, well or not; `null`: never. */
	lastRunAt: union([EpochMs, nul()]),
	/** `null`: it is off. */
	nextRunAt: union([EpochMs, nul()]),
	/** Why its last run brought no result, in one plain sentence; `null`: it did. */
	failure: union([obj({ text: str(), at: EpochMs }), nul()]),
	/** Its last results, the newest first: at most three. */
	results: arr(LoopResult),
});

/** A loop somebody made (see `Loop`). */
export type Loop = Static<typeof Loop>;

/** A loop's name. */
export const LoopName = str({ min: 1, max: 100 });
const Instruction = str({ min: 1, max: 20_000 });

/** A new loop. It is off until somebody switches it on, unless `on` says so. */
export const NewLoop = obj({
	name: LoopName,
	when: WhenInput,
	instruction: Instruction,
	location: opt(LocationInput),
	model: opt(ModelChoiceOrNull),
	on: opt(bool()),
});

/** A new loop (see `NewLoop`). */
export type NewLoop = Static<typeof NewLoop>;

/** A change of a loop: each field given replaces its own, each left out is kept. */
export const LoopChange = obj({
	name: opt(LoopName),
	when: opt(WhenInput),
	instruction: opt(Instruction),
	/** `null`: where a new session here starts. */
	location: opt(union([LocationInput, nul()])),
	model: opt(ModelChoiceOrNull),
});

/** A change of a loop (see `LoopChange`). */
export type LoopChange = Static<typeof LoopChange>;

const One = { loop: LoopId };

/** A list of loops, in the place it lives in: their sessions and results go there. A new one is empty. */
export const LoopsKind = loopsPlugin.thing("loops", {
	version: 2,
	make: { atLeast: editor, for: "people" },
	/** `loops`: what it starts with. */
	input: obj({ loops: opt(arr(NewLoop, { max: 100 })) }),
	state: {
		/** The oldest first. */
		loops: arr(Loop),
	},
	methods: {
		switchLoop: method(obj({ ...One, on: bool() })),
		/** Runs it now, also one that is off; does nothing while it runs. Answers at once. */
		runLoop: method(obj(One)),
		addLoop: method(NewLoop, obj(One)),
		/** Whoever changes it is from then on whom its sessions work for, and who is told their results. */
		changeLoop: method(obj({ ...One, change: LoopChange })),
		/** Stops it and forgets it. Its results stay as documents; its sessions go as those of older runs do. */
		removeLoop: method(obj(One)),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["loops"], atLeast: viewer },
		switch: {
			label: messages.message("tickSwitch"),
			for: "people",
			gives: ["read", "switchLoop", "runLoop"],
			atLeast: participant,
		},
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: ["switch", "addLoop", "changeLoop", "removeLoop"],
			atLeast: editor,
		},
	},
});

/** What a person may do to the loops of a place. */
export type LoopHands = {
	/** Adds one to the place's first list, which it makes if there is none. */
	readonly add: (loop: NewLoop, ctx: Context) => Promise<unknown>;
	readonly change: (loop: LoopId, change: LoopChange, ctx: Context) => Promise<unknown>;
	readonly switch: (loop: LoopId, on: boolean, ctx: Context) => Promise<unknown>;
	readonly remove: (loop: LoopId, ctx: Context) => Promise<unknown>;
};

/** The loops of a place; `hands` left out: the reader may not change them. */
export type LoopsHere = { readonly loops: readonly Loop[]; readonly hands?: LoopHands };

/** A list's id. */
export type LoopsId = IdOf<typeof LoopsKind>;

/** A list's id as a schema. */
export const LoopsId = str<LoopsId>();

type OnDays = Extract<WhenInput, { kind: "days" }>;

const WORKDAYS: OnDays = { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00" };

/** Every day, at an hour that no weekly one has. */
const EVERY_NIGHT: OnDays = { kind: "days", days: [...WEEKDAYS], at: "04:00" };

/** Once a week in the night to `day`, each at another hour: so they don't work side by side. */
function weekly(day: Weekday, at: string): OnDays {
	return { kind: "days", days: [day], at };
}

/** The loops a page offers to start from. Their instructions are `TEMPLATES`. */
export const LOOP_TEMPLATES = [
	{ template: "press-review", when: WORKDAYS },
	{ template: "architecture-review", when: weekly("mon", "01:00") },
	{ template: "bug-hunt", when: weekly("tue", "01:00") },
	{ template: "tidy-issues", when: EVERY_NIGHT },
	{ template: "docs-check", when: weekly("thu", "01:00") },
	{ template: "package-updates", when: weekly("fri", "01:00") },
	{ template: "forgotten-branches", when: weekly("sat", "01:00") },
] as const;

/** A loop to start from (see `LOOP_TEMPLATES`). */
export type LoopTemplate = (typeof LOOP_TEMPLATES)[number];

/** The most suggestions on a card, and the longest: a button shows the whole of it. */
export const SUGGESTIONS_MAX = 3;
export const SUGGESTION_MAX = 80;
/** The longest text that a card has itself; what is longer is kept as a document. */
export const SAID_MAX = 1000;

/**
 * Tells the person a loop works for that it brought something, or that it failed, or what came of their answer. With
 * neither a suggestion nor words an answer only puts it away.
 */
export const LoopNews = loopsPlugin.request("news", {
	version: 3,
	input: obj({
		/** The loop's name. */
		name: str({ min: 1, max: 100 }),
		/** The result's title, or why there is none. */
		text: str({ min: 1, max: 1000 }),
		/** The result; `null`: the run failed. */
		document: union([DocumentId, nul()]),
		/** Its session; `null`: none could be made. */
		session: union([SessionId, nul()]),
		/** What came of an answer, where it is short. */
		said: opt(str({ max: SAID_MAX })),
		/** An issue or a pull request that came of it. */
		link: opt(str({ max: 500, pattern: "^https://" })),
		/** What a tap sends, as the loop wrote it. Left out: nobody waits for an answer, as on a card from before version 2. */
		suggestions: opt(arr(str({ min: 1, max: SUGGESTION_MAX }), { max: SUGGESTIONS_MAX })),
		/** Whether it asks the person something: only then their phone rings. Left out, as before version 3: it does. */
		asks: opt(bool()),
	}),
	answer: obj({ suggestion: opt(str({ min: 1, max: SUGGESTION_MAX })), words: opt(str({ min: 1, max: 4000 })) }),
	// The older versions had none of what is new, and each of it may be left out.
	migrate: {
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Pi Roam checks what comes out of here against the schema
		input: (old) => old as { name: string; text: string; document: DocumentId | null; session: SessionId | null },
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: the same, for an answer.
		answer: (old) => old as { suggestion?: string; words?: string },
	},
	answeredBy: { atLeast: editor },
	notice: false,
	lasts: 30 * 86_400_000,
	title: messages.message("newsTitle"),
	describe: ({ name, text }) => `${name}: ${text}`,
	waiting: "New",
	validateAnswer: ({ suggestions }, { suggestion, words }) => {
		const isOffered = suggestion === undefined || suggestions?.includes(suggestion) === true;
		if (isOffered && (words === undefined || suggestions !== undefined)) return;
		throw invalid("args", "souliane.loops: this card doesn't take that answer", {
			message: messages.message("notOffered"),
		});
	},
});

/** The refusal of a time zone nobody knows. */
export function noSuchZone(zone: string) {
	return invalid("args", `souliane.loops: there is no time zone “${zone}”`, {
		message: messages.message("noZone", zone),
	});
}
