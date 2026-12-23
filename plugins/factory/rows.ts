// The stored rows as the pages and the engine see them, and the rows a new ticket makes: pure functions.

import { type EpochMs, invalid, NO_TIME, NO_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { none } from "../shared/none.ts";
import type {
	Catalog,
	FactoryId,
	NewTicket,
	Pause,
	Repository,
	Settings,
	TicketId,
	Warning,
	WorkItem,
} from "./contract.ts";
import { PRESETS } from "./contract.ts";
import { isDone } from "./endings.ts";
import { pull, work } from "./engine/flow.generated.ts";
import type { MachineWarning } from "./engine/shapes.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { messages } from "./messages.ts";
import type { TakenStep } from "./step-history.ts";
import {
	type FactoryLine,
	type ItemLine,
	NEW_IN_ITEMS,
	NO_SETUP_FAILURE,
	NOT_CHECKED,
	type RepositoryLine,
	type TakenStepLine,
} from "./tables.ts";
import { waitsForModel } from "./texts.ts";
import { NO_REQUEST, ticketKey } from "./ticks.ts";

/** A factory's settings. */
export function settingsOf(row: FactoryLine): Settings {
	const { location, model, agents, tries, merge, check, label, keepDays, privateWords, chatsHandOver } = row;
	return { location, model, agents, tries, merge, check, label, keepDays, privateWords, chatsHandOver };
}

/** The repositories to pick from, as last read. */
export function catalogOf({ reading, readAt, readFailure, found }: FactoryLine): Catalog {
	return { reading, readAt: timeOrNull(readAt), failure: readFailure, repositories: found };
}

/** Why everything stands still; `null`: it doesn't, or no longer. */
export function pauseOf({ pause, pausedUntil }: FactoryLine): Pause | null {
	return pause === "" ? null : { text: pause, until: waitsForModel(pause) ? null : timeOrNull(pausedUntil) };
}

/** A stored time; `null` for none. */
export function timeOrNull(at: EpochMs): EpochMs | null {
	return at === NO_TIME ? null : at;
}

/** Among a repository's warnings: what its check found of the machine, the sentence first and then its details. */
export const MACHINE = "machine";

/** `machine` as a repository's row keeps it. */
export function machineLines(machine: MachineWarning | null): { text: string }[] {
	return machine === null ? [] : [machine.text, ...machine.details].map((text) => ({ text }));
}

/** What the last check found of the machine; `null`: nothing. */
export function machineOf({ warnings }: Pick<RepositoryLine, "warnings">): Repository["machine"] {
	const [first, ...details] = (warnings[MACHINE] ?? []).map(({ text }) => text);
	return first === undefined ? null : { text: first, details };
}

/** What to look at in a repository itself, from everyone who said something, each thing once. */
export function warningsOf({ warnings }: Pick<RepositoryLine, "warnings">): Warning[] {
	const { [MACHINE]: _machine, ...own } = warnings;
	const said = new Map(Object.values(own).flatMap((each) => each.map((warning) => [warning.text, warning])));
	return [...said.values()];
}

/** A piece of work as a line of the Board. */
export function boardLine({
	repository,
	item,
	since,
	ticket,
	building,
	review,
	request,
	waits,
	busy,
	cost,
	seen,
}: ItemLine): WorkItem {
	const { key, kind, number, title, isByOutsider, url, state, note, leftovers } = item;
	return {
		repository,
		key,
		kind,
		number,
		title,
		isByOutsider,
		url,
		ticket: ticket === "" ? null : ticket,
		state,
		since,
		note,
		waits: waits === "" ? null : waits,
		busy: waits === "busy" || waits === "skills" ? busy : null,
		// While it goes on, its folder belongs there.
		leftovers: isDone({ item }) ? leftovers : null,
		cost: cost === 0 ? null : cost,
		building: building === NO_WORKSPACE ? null : building,
		review: review === NO_WORKSPACE ? null : review,
		request: request === NO_REQUEST ? null : request,
		seen: seen ?? [],
	};
}

/** The reasons there are. An earlier version stored letters for some: those are shown as none. */
const REASONS = new Set([...work, ...pull].map(({ only }) => only));

/** What earlier versions stored of a step whose words have changed: a loop whose turn it was, and a reason. */
const CALLED_BEFORE: ReadonlyMap<string, string> = new Map([
	["the code loop is due", "Coding is due"],
	["the review loop is due", "Reviewing is due"],
	["the ship loop is due", "Shipping is due"],
	["an agent may start", "it needs no check and an agent may start"],
]);

/** A stored step as the page shows it. */
export function takenStep({ at, order, from, to, when, only, by, note, session }: TakenStepLine): TakenStep {
	const called = CALLED_BEFORE.get(only) ?? only;
	const reason = REASONS.has(called) ? called : "";
	return {
		at,
		order,
		from,
		to,
		when: CALLED_BEFORE.get(when) ?? when,
		only: reason,
		by,
		note,
		session: session === NO_WORKSPACE ? null : session,
	};
}

/** The repositories a new ticket is for; refused when one isn't on the list, or none is left. */
export function chosenOf(listed: readonly RepositoryLine[], { repositories }: NewTicket): RepositoryLine[] {
	if (repositories === "all") return someOf([...listed]);
	if (repositories === "public") {
		if (listed.some((row) => row.public === null)) throw refusal("publicUnknown");
		return someOf(listed.filter((row) => row.public === true));
	}
	const names = new Map(repositories.map((each) => [each.toLowerCase(), each]));
	return someOf(
		[...names].map(([name, given]) => {
			const row = listed.find((each) => each.name === name);
			if (row === undefined) throw notListed(given);
			return row;
		}),
	);
}

function someOf(rows: RepositoryLine[]): RepositoryLine[] {
	if (rows.length === 0) throw refusal("noneChosen");
	return rows;
}

/** A new ticket's work in one repository, as the Board shows it until the engine's first tick. */
export function newTicketLine(made: {
	readonly factory: FactoryId;
	readonly name: string;
	readonly repository: string;
	readonly ticket: TicketId;
	readonly title: string;
	readonly now: EpochMs;
}): ItemLine {
	const { factory, name, repository, ticket, title, now } = made;
	const key = ticketKey(repository, ticket);
	return {
		factory,
		name,
		key,
		repository,
		item: {
			key,
			kind: "ticket",
			number: null,
			title,
			isByOutsider: false,
			url: null,
			state: "found",
			head: null,
			branch: null,
			tries: 0,
			rounds: 0,
			shown: null,
			weakened: [],
			secret: null,
			told: null,
			...NEW_IN_ITEMS,
			...NO_SETUP_FAILURE,
			...NOT_CHECKED,
			leftovers: null,
			since: new Date(now).toISOString(),
			note: "Waits for Coding.",
		},
		since: now,
		ticket,
		building: none(),
		review: none(),
		request: NO_REQUEST,
		waits: "",
		busy: "",
		cost: 0,
	};
}

/** The failure of a job that didn't come to its own answer: it threw, or crashed the server again and again. */
export function crashed(error: { readonly kind: string; readonly error?: unknown }): EngineFailure {
	const why = error.error instanceof Error ? error.error.message : error.kind;
	return { kind: "failed", text: `The factory could not finish this: ${why}`, retry: true };
}

/** The refusal of a request the store can't take as it is now. */
export function refusal(
	key: "modelFirst" | "twice" | "newerGone" | "elsewhere" | "noLoop" | "noPreset" | "noneChosen" | "publicUnknown",
) {
	const message = messages.message(key);
	return invalid("args", `souliane.factory: ${messages.in(undefined).render(message)}`, { message });
}

/** The refusal of a set of skills that can't be had as it was asked for. */
export function setNotTaken(why: string) {
	const message = messages.message("setNotTaken", why);
	return invalid("args", `souliane.factory: ${messages.in(undefined).render(message)}`, { message });
}

/** The refusal of a repository that isn't on the list. */
export function notListed(repository: string) {
	return invalid("args", `souliane.factory: ${repository} is not on the list: add it first`, {
		message: messages.message("notListed", repository),
	});
}

/** The loops a preset switches on. */
export function loopsOn(preset: string): readonly string[] {
	const chosen = PRESETS.find((each) => each.preset === preset);
	if (chosen === undefined) throw refusal("noPreset");
	return chosen.loops;
}
