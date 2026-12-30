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
import { none } from "../../shared/none.ts";
import { FactoryKind, type TicketId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import type { ItemLine } from "../item-tables.ts";
import { stored } from "../stored-values.ts";
import type { FactoryLine, QuestionLine, RepositoryLine, SessionLine } from "../tables.ts";
import { NO_REQUEST } from "../ticks.ts";

export const THING = ids.thing("t1", FactoryKind);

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
		madeAt: NO_TIME,
		...change,
	};
}

export function itemLine(item: Item, change: Partial<ItemLine> = {}): ItemLine {
	return {
		factory: THING,
		name: "acme/shop",
		key: item.key,
		repository: "acme/shop",
		item: stored(item),
		since: epochOf(Date.parse(item.since)),
		ticket: "" as TicketId,
		building: "" as SessionId,
		review: "" as SessionId,
		request: "" as RequestId,
		waits: "",
		busy: "",
		cost: 0,
		turn: "",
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
		tries: 2,
		merge: "ask",
		label: "factory",
		keepDays: 3,
		privateWords: ["Initech"],
		chatsHandOver: true,
		reading: false,
		readAt: NO_TIME,
		readFailure: null,
		found: [],
		pause: "",
		pausedUntil: NO_TIME,
		gaveLookBack: false,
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
		wordsDecide: false,
		answer: "",
		words: "",
		status: "",
		session: "" as SessionId,
		request: NO_REQUEST,
		...change,
	};
}
