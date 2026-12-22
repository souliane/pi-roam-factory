// Stored rows for the tests of what decides over them.
import {
	epochOf,
	NO_TIME,
	type PersonId,
	type RequestId,
	type SessionId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind, type TicketId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { none } from "../none.ts";
import type { OwnLoopLine, OwnRunLine } from "../own-loop-tables.ts";
import type { OwnLoopId } from "../own-loops.ts";
import type { FactoryLine, ItemLine, QuestionLine, RepositoryLine, SessionLine } from "../tables.ts";
import { NO_REQUEST, storedItem } from "../ticks.ts";

export const THING = ids.thing("t1", FactoryKind);

/** A run of an own loop that is over. */
export function ownRunLine(change: Partial<OwnRunLine> = {}): OwnRunLine {
	return {
		run: "o1",
		factory: THING,
		loop: "press" as OwnLoopId,
		person: "dana" as PersonId,
		workspace: "pi" as WorkspaceId,
		status: "over",
		session: "s1" as SessionId,
		machine: "m" as MachineId,
		retries: 0,
		result: null,
		document: "" as OwnRunLine["document"],
		endedAt: epochOf(Date.parse("2026-12-22T10:00:00Z")),
		remains: "there",
		archivedAt: NO_TIME,
		left: true,
		...change,
	};
}

/** An own loop that ran once. */
export function ownLoopLine(change: Partial<OwnLoopLine> = {}): OwnLoopLine {
	return {
		factory: THING,
		loop: "press" as OwnLoopId,
		workspace: "pi" as WorkspaceId,
		person: "dana" as PersonId,
		name: "Press review",
		on: true,
		when: { kind: "days", days: ["mon"], at: "07:00", zone: "UTC" },
		instruction: "Read.",
		location: null,
		model: null,
		nextRunAt: epochOf(Date.parse("2026-12-28T07:00:00Z")),
		run: "",
		waits: false,
		session: "s1" as SessionId,
		lastRunAt: epochOf(Date.parse("2026-12-22T10:00:00Z")),
		failure: null,
		leftover: null,
		results: [],
		failures: 0,
		...change,
	};
}

export function sessionLine(change: Partial<SessionLine> = {}): SessionLine {
	return {
		run: "r1",
		factory: THING,
		name: "acme/shop",
		key: "acme/shop#7",
		task: "code",
		title: "Build #7",
		facts: "{}",
		branch: null,
		head: null,
		folder: "/srv/shop",
		env: "{}",
		status: "waiting",
		byHand: false,
		session: "" as SessionId,
		ended: "",
		report: "",
		asking: false,
		retries: 0,
		person: "" as PersonId,
		workspace: "" as WorkspaceId,
		machine: "" as MachineId,
		over: NO_TIME,
		archived: false,
		...change,
	};
}

export function itemLine(item: Item, change: Partial<ItemLine> = {}): ItemLine {
	return {
		factory: THING,
		name: "acme/shop",
		key: item.key,
		repository: "acme/shop",
		item: storedItem(item),
		since: epochOf(Date.parse(item.since)),
		ticket: "" as TicketId,
		building: "" as SessionId,
		review: "" as SessionId,
		request: "" as RequestId,
		waits: "",
		busy: "",
		cost: 0,
		...change,
	};
}

export function factoryLine(change: Partial<FactoryLine> = {}): FactoryLine {
	return {
		factory: THING,
		workspace: ids.workspace("w1"),
		person: ids.person("ada"),
		location: null,
		model: null,
		agents: 2,
		tries: 2,
		merge: "ask",
		label: "factory",
		keepDays: 3,
		privateWords: ["Initech"],
		reading: false,
		readAt: NO_TIME,
		readFailure: null,
		found: [],
		pause: "",
		pausedUntil: NO_TIME,
		...change,
	};
}

/** acme/shop as it was checked. */
export function repositoryLine(change: Partial<RepositoryLine> = {}): RepositoryLine {
	return {
		factory: THING,
		name: "acme/shop",
		repository: "acme/shop",
		folder: "",
		public: false,
		checking: false,
		checkedAt: NO_TIME,
		failure: null,
		warnings: {},
		setupUntil: NO_TIME,
		withoutSetup: false,
		setupCause: "",
		setupFailedAt: NO_TIME,
		setupBase: "",
		setupRepair: none<TicketId>(),
		...change,
	};
}

/** The question whether to merge #12. */
export function questionLine(change: Partial<QuestionLine> = {}): QuestionLine {
	return {
		question: "q1",
		factory: THING,
		name: "acme/shop",
		repository: "acme/shop",
		key: "pull:12",
		loop: "ship",
		card: "merge",
		title: "Remember the address",
		text: "Merge #12?",
		choices: ["Merge", "Not now"],
		links: [],
		answer: "",
		session: "" as SessionId,
		request: NO_REQUEST,
		...change,
	};
}
