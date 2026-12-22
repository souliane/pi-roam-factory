// The contract of loops people make themselves: an instruction that runs in a new session at its times and hands in a
// text, such as a morning press review. GitHub and the board have no part in it. `contract.ts` gives a factory these
// members; everything else about them is in the files beside this one (`own-loop-*.ts`). Data only.

import {
	arr,
	type Brand,
	bool,
	EpochMs,
	editor,
	int,
	invalid,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { LocationInput } from "@earendil-works/pi-roam/v1/harness";
import { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import { LocationOrNull, ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";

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

/** An own loop's id. */
export type OwnLoopId = Brand<string, "souliane.factory.own-loop">;
export const OwnLoopId = str<OwnLoopId>();

/** What a run handed in. */
const OwnResult = obj({
	at: EpochMs,
	title: str(),
	/** Its text; `null`: it said that nothing is new. */
	document: union([DocumentId, nul()]),
});

/** What a run handed in (see `OwnResult`). */
export type OwnResult = Static<typeof OwnResult>;

/** A loop somebody made. */
export const OwnLoop = obj({
	loop: OwnLoopId,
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
	results: arr(OwnResult),
});

/** A loop somebody made (see `OwnLoop`). */
export type OwnLoop = Static<typeof OwnLoop>;

/** The name of a loop of one's own. */
export const OwnLoopName = str({ min: 1, max: 100 });
const Instruction = str({ min: 1, max: 20_000 });

/** A new own loop. It is off until somebody switches it on, unless `on` says so. */
export const NewOwnLoop = obj({
	name: OwnLoopName,
	when: WhenInput,
	instruction: Instruction,
	location: opt(LocationInput),
	model: opt(ModelChoiceOrNull),
	on: opt(bool()),
});

/** A new own loop (see `NewOwnLoop`). */
export type NewOwnLoop = Static<typeof NewOwnLoop>;

/** A change of an own loop: each field given replaces its own, each left out is kept. */
export const OwnLoopChange = obj({
	name: opt(OwnLoopName),
	when: opt(WhenInput),
	instruction: opt(Instruction),
	/** `null`: where a new session here starts. */
	location: opt(union([LocationInput, nul()])),
	model: opt(ModelChoiceOrNull),
});

/** A change of an own loop (see `OwnLoopChange`). */
export type OwnLoopChange = Static<typeof OwnLoopChange>;

const One = { loop: OwnLoopId };

/** The state a factory has for them. */
export const ownLoopState = {
	/** The loops people made, the oldest first. */
	ownLoops: arr(OwnLoop),
};

/** The methods a factory has for them. */
export const ownLoopMethods = {
	switchOwnLoop: method(obj({ ...One, on: bool() })),
	/** Runs it now, also one that is off; does nothing while it runs. Answers at once. */
	runOwnLoop: method(obj(One)),
	addOwnLoop: method(NewOwnLoop, obj(One)),
	/** Whoever changes it is from then on whom its sessions work for, and who is told their results. */
	changeOwnLoop: method(obj({ ...One, change: OwnLoopChange })),
	/** Stops it and forgets it. Its results stay as documents; its sessions go as those of older runs do. */
	removeOwnLoop: method(obj(One)),
};

/** The loops a page offers to start from. Their instructions are `TEMPLATES`. */
export const OWN_LOOP_TEMPLATES: readonly { readonly template: "press-review"; readonly when: WhenInput }[] = [
	{ template: "press-review", when: { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00" } },
];

/** Tells the person a loop works for that it brought something, or that it failed. Any answer only puts it away. */
export const OwnLoopNews = factoryPlugin.request("own-loop-news", {
	version: 1,
	input: obj({
		/** The loop's name. */
		name: str({ min: 1, max: 100 }),
		/** The result's title, or why there is none. */
		text: str({ min: 1, max: 1000 }),
		/** The result; `null`: the run failed. */
		document: union([DocumentId, nul()]),
		/** Its session; `null`: none could be made. */
		session: union([SessionId, nul()]),
	}),
	answer: obj({}),
	answeredBy: { atLeast: editor },
	notice: false,
	lasts: 30 * 86_400_000,
	title: messages.message("ownLoopNews"),
	describe: ({ name, text }) => `${name}: ${text}`,
	waiting: "New",
});

/** The refusal of a time zone nobody knows. */
export function noSuchZone(zone: string) {
	return invalid("args", `souliane.factory: there is no time zone “${zone}”`, {
		message: messages.message("noZone", zone),
	});
}
