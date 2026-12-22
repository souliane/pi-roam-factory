// Invented data of a web shop's repositories, for the page tests and the pictures in the README.

import type { RequestId, SessionId } from "@earendil-works/pi-roam/v1";
import type { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import type {
	Catalog,
	Loop,
	LoopRun,
	Repository,
	Settings,
	Ticket,
	TicketId,
	WorkItem,
	WorkState,
} from "../contract.ts";
import type { OwnLoop, OwnLoopId } from "../own-loops.ts";
import type { PictureId, Seen } from "../pictures.ts";
import type { Score } from "../score.ts";
import { deviceZone } from "../when.ts";
import { noteFor } from "./engine-words.ts";

const MINUTE = 60_000;

/** A time `minutes` before now (after it when negative), and a little more than the page's clock may lag behind. */
export function ago(minutes: number) {
	return ids.epochMs(Date.now() - minutes * MINUTE - 35_000);
}

export const SETTINGS: Settings = {
	location: { machine: "local", folder: "/home/ada/factory" } as unknown as NonNullable<Settings["location"]>,
	model: null,
	agents: 2,
	tries: 2,
	merge: "ask",
	label: "factory",
	keepDays: 3,
	privateWords: [],
};

export function loops(on: readonly string[] = ["code", "review", "ship"]): Loop[] {
	return [
		{ loop: "code", everyMinutes: 10, instruction: "Build what the issue asks for." },
		{ loop: "review", everyMinutes: 5, instruction: "Review the change." },
		{ loop: "ship", everyMinutes: 10, instruction: "Bring it to the merge." },
	].map((loop) => ({ ...loop, shipped: true, on: on.includes(loop.loop) }));
}

export function repository(name = "acme/shop", over: Partial<Repository> = {}): Repository {
	return {
		repository: name,
		folder: null,
		public: true,
		checking: false,
		checkedAt: ago(20),
		failure: null,
		warnings: [],
		machine: null,
		picturesOnGitHub: true,
		...over,
	};
}

export function run(loop: string, over: Partial<LoopRun> = {}): LoopRun {
	return {
		repository: "acme/shop",
		loop,
		running: false,
		lastRunAt: ago(4),
		nextRunAt: ago(-6),
		did: [],
		failure: null,
		...over,
	};
}

/** A piece of work with the sentence the engine has for it. */
export function item(number: number, state: WorkState, over: Partial<WorkItem> = {}): WorkItem {
	const made = {
		repository: "acme/shop",
		key: `pull:${number}`,
		kind: "pull",
		number,
		title: `Change ${number}`,
		url: `https://github.com/acme/shop/pull/${number}`,
		ticket: null,
		state,
		since: ago(12),
		note: "",
		waits: null,
		busy: null,
		building: null,
		review: null,
		leftovers: null,
		cost: null,
		request: null,
		seen: [],
	} as const satisfies WorkItem;
	const all: WorkItem = { ...made, ...over };
	return { ...all, note: over.note ?? noteFor(all, state) };
}

/** What one change shows of a page on a phone. */
export const SEEN: Seen = {
	page: "/basket",
	what: "The price with tax",
	width: 390,
	before: "before" as PictureId,
	after: "after" as PictureId,
};

export const REQUEST = "r1" as RequestId;
export const SESSION: SessionId = ids.session("s1");
export const REVIEW: SessionId = ids.session("s2");
export const TICKET = "t1" as TicketId;

export function ticket(over: Partial<Ticket> = {}): Ticket {
	return {
		ticket: TICKET,
		title: "Move to Python 3.14",
		text: "Use Python 3.14 everywhere; the tests pass on it.",
		createdAt: ago(90),
		by: "Ada",
		repositories: ["acme/shop", "acme/search", "acme/emails"],
		...over,
	};
}

export const CATALOG: Catalog = {
	reading: false,
	readAt: ago(1),
	failure: null,
	repositories: [
		{ repository: "acme/shop", public: true, archived: false, fork: false },
		{ repository: "acme/search", public: true, archived: false, fork: false },
		{ repository: "acme/emails", public: true, archived: false, fork: false },
		{ repository: "acme/stock", public: false, archived: false, fork: false },
		{ repository: "acme/old-shop", public: true, archived: true, fork: false },
		{ repository: "acme/a-fork", public: true, archived: false, fork: true },
	],
};

/** The id an added own loop gets. */
export const NEW_LOOP = "own-new" as OwnLoopId;
export const DOCUMENT = "d1" as DocumentId;

/** A press review as somebody made it. */
export function ownLoop(over: Partial<OwnLoop> = {}): OwnLoop {
	return {
		loop: "own1" as OwnLoopId,
		name: "Press review",
		on: true,
		when: { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00", zone: deviceZone() },
		instruction: "Read the news about web shops.",
		location: null,
		model: null,
		running: false,
		waits: false,
		session: null,
		lastRunAt: ago(200),
		nextRunAt: ago(-1240),
		failure: null,
		results: [],
		...over,
	};
}

const NO_SHARE = { hits: 0, of: 0 };

/** A month with little in it, and one with enough for percentages. */
export const SCORE: Score = {
	now: {
		month: "2026-12",
		merged: 4,
		minutes: 185,
		timed: 3,
		firstPassed: { hits: 2, of: 3 },
		idleRounds: { hits: 1, of: 2 },
		cameBack: { hits: 0, of: 4 },
		cost: null,
		priced: 0,
	},
	before: {
		month: "2026-11",
		merged: 20,
		minutes: 95,
		timed: 20,
		firstPassed: { hits: 15, of: 20 },
		idleRounds: NO_SHARE,
		cameBack: { hits: 1, of: 20 },
		cost: 1.2,
		priced: 20,
	},
	pieces: [
		{
			repository: "acme/shop",
			key: "acme/shop#48",
			number: 48,
			title: "Show the delivery date",
			url: "https://github.com/acme/shop/pull/48",
			merged: ago(60),
			way: { minutes: 185, waited: 20, tries: 0, rounds: 1, findings: 2, cards: 1 },
			cost: 0.42,
			steps: [
				{ task: "code", model: "m-1", effort: "high" },
				{ task: "review", model: null, effort: "" },
			],
		},
		{
			repository: "acme/shop",
			key: "acme/shop#40",
			number: 40,
			title: "Round prices",
			url: null,
			merged: ago(3000),
			way: null,
			cost: null,
			steps: [],
		},
	],
};
