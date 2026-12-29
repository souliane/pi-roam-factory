// The stored rows as the pages and the engine see them, and the rows a new ticket makes: pure functions.

import { type EpochMs, NO_TIME, NO_WORKSPACE, type SessionId } from "@earendil-works/pi-roam/v1";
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
	WorkState,
} from "./contract.ts";
import { PRESETS } from "./contract.ts";
import { isDone } from "./endings.ts";
import { pull, work } from "./engine/flow.generated.ts";
import type { MachineWarning } from "./engine/shapes.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { type ItemLine, SINCE_THE_FIRST, WAS_CHECKED } from "./item-tables.ts";
import { refused } from "./refused.ts";
import type { TakenStep } from "./step-history.ts";
import type { FactoryLine, RepositoryLine, TakenStepLine } from "./tables.ts";
import { waitsForModel } from "./texts.ts";
import { NO_REQUEST, ticketKey } from "./ticks.ts";

/** A factory's settings. */
export function settingsOf(row: FactoryLine): Settings {
	const { location, model, tries, merge, label, keepDays, privateWords, chatsHandOver } = row;
	return { location, model, tries, merge, label, keepDays, privateWords, chatsHandOver };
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

/** Kept among a repository's warnings, though it is none: how many open issues lack the label, in a sentence. */
export const UNLABELLED = "unlabelled";

/** That sentence; `null`: there is none, or nobody counts. */
export function unlabelledOf({ warnings }: Pick<RepositoryLine, "warnings">): Repository["unlabelled"] {
	return warnings[UNLABELLED]?.[0]?.text ?? null;
}

/** What to look at in a repository itself, from everyone who said something, each thing once. */
export function warningsOf({ warnings }: Pick<RepositoryLine, "warnings">): Warning[] {
	const { [MACHINE]: _machine, [UNLABELLED]: _number, ...own } = warnings;
	const said = new Map(Object.values(own).flatMap((each) => each.map((warning) => [warning.text, warning])));
	return [...said.values()];
}

function sessionOrNull(session: SessionId): SessionId | null {
	return session === NO_WORKSPACE ? null : session;
}

/** What a line waits for, as it is shown. "skills": as an earlier version left one, which goes on at the next look. */
export function waitsOf(waits: ItemLine["waits"]): WorkItem["waits"] {
	return waits === "" || waits === "skills" ? null : waits;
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
	turn,
}: ItemLine): WorkItem {
	const { key, kind, number, title, isByOutsider, url, state, note, leftovers, outdated } = item;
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
		waits: waitsOf(waits),
		turn: turn || null,
		busy: waits === "busy" ? busy : null,
		// While it goes on, its folder belongs there.
		leftovers: isDone({ item }) ? leftovers : null,
		cost: cost === 0 ? null : cost,
		building: sessionOrNull(building),
		review: sessionOrNull(review),
		request: request === NO_REQUEST ? null : request,
		outdated,
		seen: seen ?? [],
	};
}

/** The reasons there are; another one, of an earlier version, is shown as none. */
const REASONS = new Set([...work, ...pull].map(({ only }) => only));

/** A state as it is called now: what was looked at before it was built was found, and waited. */
function stateNow(state: WorkState): WorkState {
	return WAS_CHECKED.has(state) ? "found" : state;
}

/** A stored step as the page shows it. */
export function takenStep({ session, only, from, to, ...step }: TakenStepLine): TakenStep {
	const reason = REASONS.has(only) ? only : "";
	const { at, order, when, by, note, words, found = [] } = step;
	return {
		at,
		order,
		from: stateNow(from),
		to: stateNow(to),
		when,
		only: reason,
		by,
		note,
		words,
		found,
		session: sessionOrNull(session),
	};
}

/** The repositories a new ticket is for; refused when one isn't on the list, or none is left. */
export function chosenOf(listed: readonly RepositoryLine[], { repositories }: NewTicket): RepositoryLine[] {
	if (repositories === "all") return someOf([...listed]);
	if (repositories === "public") {
		if (listed.some((row) => row.public === null)) throw refused("publicUnknown");
		return someOf(listed.filter((row) => row.public === true));
	}
	const names = new Map(repositories.map((each) => [each.toLowerCase(), each]));
	return someOf(
		[...names].map(([name, given]) => {
			const row = listed.find((each) => each.name === name);
			if (row === undefined) throw refused("notListed", given);
			return row;
		}),
	);
}

function someOf(rows: RepositoryLine[]): RepositoryLine[] {
	if (rows.length === 0) throw refused("noneChosen");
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
	readonly wishes?: readonly string[];
}): ItemLine {
	const { factory, name, repository, ticket, title, now, wishes = [] } = made;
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
			...SINCE_THE_FIRST,
			wishes: [...wishes],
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
		turn: "",
	};
}

/** The failure of a job that didn't come to its own answer: it threw, or crashed the server again and again. */
export function crashed(error: { readonly kind: string; readonly error?: unknown }): EngineFailure {
	const why = error.error instanceof Error ? error.error.message : error.kind;
	return { kind: "failed", text: `The factory could not finish this: ${why}`, retry: true };
}

/** The loops a preset switches on. */
export function loopsOn(preset: string): readonly string[] {
	const chosen = PRESETS.find((each) => each.preset === preset);
	if (chosen === undefined) throw refused("noPreset");
	return chosen.loops;
}
