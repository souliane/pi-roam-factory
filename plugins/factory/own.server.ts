// The plugin's store as its own server code calls it (`FactoryStore`). It checks no caller: the kinds over it are held by
// those the things layer let in, and check what a caller may do beyond that.

import {
	arr,
	bool,
	method,
	nul,
	obj,
	opt,
	PersonId,
	queries,
	type RequestId,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { Answerer, AskedFirst, Decided, HandedAdvice } from "./advice.ts";
import {
	Catalog,
	FactoryId,
	Loop,
	LoopId,
	LoopRun,
	NewTicket,
	Pause,
	PresetId,
	REPOSITORY_CHANGE,
	Repository,
	RepositoryName,
	Settings,
	SettingsChange,
	Ticket,
	TicketId,
	Waits,
	WORK_ASKED,
	WorkItem,
	WorkState,
} from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { CheckedLooks, NewFaults } from "./reports.ts";
import { Count } from "./score-tables.ts";
import { GivenTo, TakenStep } from "./step-history.ts";
import { Look, Seen } from "./stranger-review.ts";
import { Turn } from "./turn.ts";

/** What every member is about. */
const ONE = { factory: FactoryId };

/** A factory's settings and the repositories to pick from. */
const Kept = obj({ settings: Settings, catalog: Catalog, pause: union([Pause, nul()]) });

/** The factories with everything they keep, and the jobs that run their loops (`store.ts`). */
export const FactoryStore = factoryPlugin.local("store", {
	version: 2,
	params: {},
	members: {
		/** One factory by its id. */
		kept: queries(Kept, { one: obj(ONE) }),
		/** Its loops in their order. */
		loops: queries(Loop, { of: obj(ONE) }),
		/** Its repositories by name. */
		repositories: queries(Repository, { of: obj(ONE) }),
		/** How its loops go, by repository. */
		runs: queries(LoopRun, { of: obj(ONE) }),
		/** Its tickets, the newest first. */
		tickets: queries(Ticket, { of: obj(ONE) }),
		/** Its work, the newest change first. */
		board: queries(WorkItem, { of: obj(ONE) }),
		/** What was counted of its work, also of what the Board no longer shows. */
		scores: queries(obj({ ...ONE, name: str(), key: str(), count: Count }), { of: obj(ONE) }),
		/** The steps a piece of work took, the oldest first; `name`: its repository in lower case. */
		history: queries(TakenStep, { of: obj({ ...ONE, name: str(), key: str() }) }),
		/** The skills each agent of a piece of work was given, the oldest first. */
		given: queries(GivenTo, { of: obj({ ...ONE, name: str(), key: str() }) }),
		/** The pieces of work of every factory or of one, by what its place on the Board comes from. */
		works: queries(obj({ ...ONE, state: WorkState, waits: Waits }), { all: obj({}), of: obj(ONE) }),
		/** The open questions that are about no piece of work. */
		asks: queries(obj(ONE), { all: obj({}), of: obj(ONE) }),
		/** Every loop in every repository of every factory, by whether its last run failed. */
		fails: queries(obj({ ...ONE, failing: bool() }), { all: obj({}) }),
		/** Keeps a new factory with every loop off, before the commit that makes it. */
		make: method(
			obj({
				...ONE,
				workspace: WorkspaceId,
				person: PersonId,
				location: opt(Location),
				repositories: arr(RepositoryName),
				preset: opt(PresetId),
				model: opt(ModelChoice),
			}),
		),
		/** Forgets a factory and stops what runs for it. Safe to repeat. */
		forget: method(obj(ONE)),
		choosePreset: method(obj({ ...ONE, preset: PresetId })),
		switchLoop: method(obj({ ...ONE, loop: LoopId, on: bool() })),
		runNow: method(obj({ ...ONE, loop: LoopId, repository: opt(RepositoryName) })),
		check: method(obj({ ...ONE, repository: RepositoryName })),
		find: method(obj(ONE)),
		addRepository: method(obj({ ...ONE, repository: RepositoryName, folder: opt(str()) })),
		removeRepository: method(obj({ ...ONE, repository: RepositoryName })),
		changeRepository: method(obj({ ...ONE, repository: RepositoryName, ...REPOSITORY_CHANGE })),
		/** `location`: placed on its machine; with it, `person` is whom the factory works for from now on. */
		change: method(
			obj({ ...ONE, change: SettingsChange, moved: opt(obj({ location: Location, person: PersonId })) }),
			Settings,
		),
		changeLoop: method(obj({ ...ONE, loop: LoopId, instruction: opt(str()) })),
		createTicket: method(
			obj({ ...ONE, ticket: NewTicket, by: str() }),
			obj({ ticket: TicketId, repositories: arr(RepositoryName) }),
		),
		closeTicket: method(obj({ ...ONE, ticket: TicketId })),
		askNow: method(obj({ ...ONE, repository: RepositoryName, key: str() }), obj({ request: str<RequestId>() })),
		setTurn: method(obj({ ...ONE, repository: RepositoryName, key: str(), turn: Turn })),
		setTicketTurn: method(obj({ ...ONE, ticket: TicketId, turn: Turn })),
		work: method(obj({ ...ONE, ...WORK_ASKED }), obj({ text: str() })),
		tryAgain: method(obj({ ...ONE, ...WORK_ASKED })),
		stop: method(obj({ ...ONE, ...WORK_ASKED })),
		/** The projects whose factory wants chats to hand their work over. */
		handingOver: method(obj({}), arr(WorkspaceId)),
		/** Whom a factory works for, and where it is; `null`: it is gone. */
		whose: method(obj(ONE), union([obj({ person: PersonId, workspace: WorkspaceId }), nul()])),
		/** Where the factories are. */
		places: method(obj({}), arr(obj({ workspace: WorkspaceId }))),
		/** Notes where a factory is now; its new sessions go there. */
		placed: method(obj({ ...ONE, workspace: WorkspaceId })),
		/** Whether session `session` is the factory's own: a loop started it, or it answers a question of one of those. */
		started: method(obj({ session: SessionId }), bool()),
		/** The skills changed: what waits for one is tried again at once. */
		skillsChanged: method(obj(ONE)),
		/** The names session `session` starts everything under, as JSON: a row for each time it was put to work. */
		namesOf: queries(str(), { session: obj({ session: SessionId }) }),
		/** Shows the session that reviews a stranger's change what it asks to see of it. */
		look: method(obj({ session: SessionId, look: Look }), Seen),
		/**
		 * Keeps the pictures of the review in `session`, and answers what its pages have that they didn't have before.
		 * `wrong`: what its agent can still repair.
		 */
		lookedAt: method(
			obj({ session: SessionId, looks: CheckedLooks }),
			obj({ wrong: union([str(), nul()]), faults: NewFaults }),
		),
		/** What the texts of session `session` hold that must not get onto GitHub, in a few words; `null`: nothing. */
		heldBack: method(obj({ session: SessionId, text: str(), answers: arr(str()) }), union([str(), nul()])),
		/** Takes a question of session `session`, and says who answers it. */
		askFirst: method(obj({ session: SessionId, asked: AskedFirst }), Answerer),
		/** Keeps what session `session` answers; `false`: nobody waits for it any more. */
		advise: method(obj({ session: SessionId, advice: HandedAdvice }), bool()),
		/** The questions of the work that session `session` does, with what became of them. */
		decided: method(obj({ session: SessionId }), arr(Decided)),
		/** By question of session `session`: whether it is a person's. */
		forAPerson: queries(bool(), { session: obj({ session: SessionId }) }),
		/** The engine's facts, as JSON, of the work session `session` does now; `null`: it does none. */
		factsOf: method(obj({ session: SessionId }), union([str(), nul()])),
		/** Keeps what session `session`'s agent reports, as JSON; `false`: no run of it is under way. */
		report: method(obj({ session: SessionId, report: str() }), bool()),
	},
});

/** A factory as kept (see `Kept`). */
export type Kept = Static<typeof Kept>;
