// The plugin's tables. Everything is keyed by its factory, and by `name` for what belongs to one repository: `owner/name`
// in lower case, since GitHub's names have no case. Columns carry no bounds: the wire's shapes check what comes in. From
// its version 1 on a table changes by a new version with a migration only.

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
	evolveTable,
	FolderColumn,
	int,
	json,
	map,
	NO_TIME,
	nul,
	num,
	obj,
	opt,
	PersonId,
	type RequestId,
	type RowOf,
	type Schema,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { none } from "../shared/none.ts";
import { FactoryId, TicketId, type WorkState } from "./contract.ts";
import type { Groundwork, Item, Task } from "./engine/shapes.ts";
import type { PictureId } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import type { Card } from "./question.ts";

const noneOr = <T>(schema: Schema<T>) => union([schema, nul()]);

const Location = obj({ machine: str<MachineId>(), folder: FolderColumn });
const Model = obj({
	provider: str<ProviderId>(),
	model: str<ModelId>(),
	thinking: str<ModelChoice["thinking"]>(),
});
const Failure = obj({ text: str(), at: EpochMs, retry: bool() });
const Warning = obj({ text: str(), url: opt(str()) });
const Texts = arr(str());

/** A factory: its settings, and the repositories there are to pick from. */
export const FirstFactories = factoryPlugin.table("factories", {
	version: 1,
	columns: {
		factory: FactoryId,
		/** Where it is: its sessions go there. */
		workspace: WorkspaceId,
		/** Whom the factory works for: who chose the machine. Sessions are made and questions asked in their name. */
		person: PersonId,
		location: json(noneOr(Location), { version: 1 }),
		model: json(noneOr(Model), { version: 1 }),
		agents: int(),
		tries: int(),
		merge: str<"ask" | "by-itself">(),
		label: str(),
		keepDays: int(),
		privateWords: json(Texts, { version: 1 }),
		reading: bool(),
		/** 0: never. */
		readAt: EpochMs,
		readFailure: json(noneOr(Failure), { version: 1 }),
		found: json(arr(obj({ repository: str(), public: bool(), archived: bool(), fork: bool() })), { version: 1 }),
	},
	key: ["factory"],
});

/** Version 2: why everything stands still, and until when (0: it doesn't). */
export const FactoriesWithPause = evolveTable(FirstFactories, (t) =>
	t.add("pause", str({ default: "" })).add("pausedUntil", int<EpochMs>({ default: NO_TIME })),
);

/** Version 3: whether chats in its project hand their work to it. */
export const FactoriesWithChats = evolveTable(FactoriesWithPause, (t) =>
	t.add("chatsHandOver", bool({ default: true })),
);

/** Version 4: whether a wish is checked before anyone builds it. */
export const Factories = evolveTable(FactoriesWithChats, (t) => t.add("check", bool({ default: false })));

/** A factory's row. */
export type FactoryLine = RowOf<ColumnsOf<typeof Factories>>;

/** A factory's loops. */
export const Loops = factoryPlugin.table("loops", {
	version: 1,
	columns: {
		factory: FactoryId,
		loop: str(),
		/** Its place on the page. */
		place: int(),
		on: bool(),
		everyMinutes: int(),
		/** A person's own text; `""`: the shipped one. */
		instruction: str(),
	},
	key: ["factory", "loop"],
});

/** A loop's row. */
export type LoopLine = RowOf<ColumnsOf<typeof Loops>>;

/** A factory's repositories. */
export const FirstRepositories = factoryPlugin.table("repositories", {
	version: 1,
	columns: {
		factory: FactoryId,
		name: str(),
		/** `owner/name` as a person wrote it. */
		repository: str(),
		/** Its clone: a full path, or a folder below the settings' one; `""`: the one of its name there. */
		folder: str(),
		public: json(noneOr(bool()), { version: 1 }),
		checking: bool(),
		/** 0: never. */
		checkedAt: EpochMs,
		failure: json(noneOr(Failure), { version: 1 }),
		/** What to look at, by who said it: the check, or a loop. Each replaces its own only. */
		warnings: json(map(arr(Warning)), { version: 1 }),
	},
	key: ["factory", "name"],
});

/**
 * Version 2, about its `.factory/setup`: until when nothing starts there since that failed (0: it didn't), and whether a
 * person said to work without it until it works again.
 */
export const RepositoriesWithSetup = evolveTable(FirstRepositories, (t) =>
	t.add("setupUntil", int<EpochMs>({ default: NO_TIME })).add("withoutSetup", bool({ default: false })),
);

/** Version 3: whether a review's pictures go onto its pull request, too; left out: nobody chose. */
export const RepositoriesWithPictures = evolveTable(RepositoriesWithSetup, (t) =>
	t.add("picturesOnGitHub", opt(bool())),
);

/**
 * Version 4, about the last failure of its setup: why, when (0: it works) and at which commit of the default branch; and
 * the ticket by which an agent repairs it (`""`: none does).
 */
export const Repositories = evolveTable(RepositoriesWithPictures, (t) =>
	t
		.add("setupCause", str({ default: "" }))
		.add("setupFailedAt", int<EpochMs>({ default: NO_TIME }))
		.add("setupBase", str({ default: "" }))
		.add("setupRepair", str<TicketId>({ default: none() })),
);

/** A repository's row. */
export type RepositoryLine = RowOf<ColumnsOf<typeof Repositories>>;

/** How each loop goes in each repository. */
export const LoopRuns = factoryPlugin.table("loop-runs", {
	version: 1,
	columns: {
		factory: FactoryId,
		name: str(),
		loop: str(),
		repository: str(),
		/** Whether it runs now; at most one loop does in a repository. */
		running: bool(),
		/**
		 * To run as soon as it can, also while it is off: `hand`, a person said so, and what it starts starts; `told`, there
		 * is an answer or a session's end to tell the engine, and what it starts waits until the loop is on.
		 */
		wanted: str<"" | "told" | "hand">(),
		/** When it is due; 0: it is off. */
		nextRunAt: EpochMs,
		/** 0: never. */
		lastRunAt: EpochMs,
		/** Failures in a row. */
		failures: int(),
		did: json(Texts, { version: 1 }),
		failure: json(noneOr(Failure), { version: 1 }),
	},
	key: ["factory", "name", "loop"],
});

/** A row of how a loop goes in a repository. */
export type LoopRunLine = RowOf<ColumnsOf<typeof LoopRuns>>;

/** The tickets written here. */
export const FirstTickets = factoryPlugin.table("tickets", {
	version: 1,
	columns: {
		factory: FactoryId,
		ticket: TicketId,
		title: str(),
		text: str(),
		createdAt: EpochMs,
		by: str(),
		repositories: json(Texts, { version: 1 }),
	},
	key: ["factory", "ticket"],
});

/** Version 2: whether it is built as it is, without a check. */
export const Tickets = evolveTable(FirstTickets, (t) => t.add("asItIs", bool({ default: false })));

/** A ticket's row. */
export type TicketLine = RowOf<ColumnsOf<typeof Tickets>>;

/** A piece of work as the engine wrote it, stored without bounds. */
const STORED_ITEM = {
	key: str(),
	kind: str<Item["kind"]>(),
	number: noneOr(int()),
	title: str(),
	url: noneOr(str()),
	state: str<WorkState>(),
	head: noneOr(str()),
	branch: noneOr(str()),
	tries: int(),
	rounds: int(),
	shown: noneOr(str()),
	weakened: Texts,
	secret: noneOr(str()),
	leftovers: noneOr(str()),
	since: str(),
	note: str(),
};

const FirstStoredItem = obj(STORED_ITEM);
const SecondStoredItem = obj({ ...STORED_ITEM, told: noneOr(str()) });

/** The engine's lists of work, a row per piece, with the sessions and the question we have for it. */
export const FirstItems = factoryPlugin.table("items", {
	version: 1,
	columns: {
		factory: FactoryId,
		name: str(),
		key: str(),
		repository: str(),
		item: json(FirstStoredItem, { version: 1 }),
		since: EpochMs,
		/** `""`: none. */
		ticket: TicketId,
		building: SessionId,
		review: SessionId,
		request: str<RequestId>(),
		/** What its session waits for: a free place, or a person's answer in it. */
		waits: str<"" | "place" | "off" | "busy" | "setup" | "skills" | "answer">(),
	},
	key: ["factory", "name", "key"],
	indexes: { by_since: ["factory", "since", "name", "key"] },
});

/** Version 2: what its sessions cost, in US dollars. */
export const ItemsWithCost = evolveTable(FirstItems, (t) => t.add("cost", num({ default: 0 })));

/** What a change looks like, as `Seen` in `pictures.ts`, stored without bounds. */
const StoredSeen = arr(
	obj({
		page: str(),
		what: str(),
		width: int(),
		before: noneOr(str<PictureId>()),
		after: str<PictureId>(),
	}),
);

/**
 * Version 3: what a passed review told the owner only, and what it saw of the pages (`seen`, left out: nothing),
 * and how full the machine is it waits for (`busy`).
 */
export const ItemsWithSeen = evolveTable(ItemsWithCost, (t) =>
	t
		.json(
			"item",
			json(SecondStoredItem, {
				version: 2,
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what the version before stored.
				migrate: (old) => ({ ...(old as Static<typeof FirstStoredItem>), told: null }),
			}),
		)
		.add("seen", opt(json(StoredSeen, { version: 1 })))
		.add("busy", str({ default: "" })),
);

/** What version 4 added to a piece of work, for one from before it. */
export const NEW_IN_ITEMS = { forPerson: null, repairedHead: null, visible: [] };

/** Version 4: what people see of a change, and what a review left to a person. */
const FOURTH_ITEM = {
	...STORED_ITEM,
	told: noneOr(str()),
	forPerson: noneOr(str()),
	repairedHead: noneOr(str()),
	visible: Texts,
};
const FourthStoredItem = obj(FOURTH_ITEM);

export const ItemsWithVisible = evolveTable(ItemsWithSeen, (t) =>
	t.json(
		"item",
		json(FourthStoredItem, {
			version: 3,
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: what the version before stored.
			migrate: (old) => ({ told: null, ...(old as Static<typeof FirstStoredItem>), ...NEW_IN_ITEMS }),
		}),
	),
);

/**
 * Version 5: whether somebody without write access wrote it. Of what came from GitHub before, nobody knows: it counts as
 * such a person's until it is looked at again.
 */
const FIFTH_ITEM = { ...FOURTH_ITEM, isByOutsider: bool() };

export const ItemsWithAuthor = evolveTable(ItemsWithVisible, (t) =>
	t.json(
		"item",
		json(obj(FIFTH_ITEM), {
			version: 4,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const item = { told: null, ...NEW_IN_ITEMS, ...(old as Static<typeof FirstStoredItem>) };
				return { ...item, isByOutsider: isFromGitHub(item) };
			},
		}),
	),
);

/** What version 6 added to a piece of work, for one from before it. */
export const NO_SETUP_FAILURE = { setupFails: null };

/** Version 6: why its setup fails, though it works on the branch it goes to. */
const SIXTH_ITEM = { ...FIFTH_ITEM, setupFails: noneOr(str()) };

export const ItemsWithSetup = evolveTable(ItemsWithAuthor, (t) =>
	t.json(
		"item",
		json(obj(SIXTH_ITEM), {
			version: 5,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Static<typeof FirstStoredItem> & { readonly isByOutsider?: boolean };
				const item = { told: null, ...NEW_IN_ITEMS, ...NO_SETUP_FAILURE, ...known };
				return { ...item, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** What version 7 added to a piece of work, for one from before it. */
export const NOT_CHECKED = { checked: null, groundwork: null };

const StoredGroundwork = obj({
	verdict: str<Groundwork["verdict"]>(),
	why: str(),
	instead: noneOr(str()),
	context: arr(obj({ from: str(), what: str(), url: noneOr(str()) })),
	couldNotRead: Texts,
	decision: noneOr(str()),
});

/** Version 7: what its check found before anyone builds it, and of which text. */
export const Items = evolveTable(ItemsWithSetup, (t) =>
	t.json(
		"item",
		json(obj({ ...SIXTH_ITEM, checked: noneOr(str()), groundwork: noneOr(StoredGroundwork) }), {
			version: 6,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Static<typeof FirstStoredItem> & { readonly isByOutsider?: boolean };
				const item = { told: null, ...NEW_IN_ITEMS, ...NO_SETUP_FAILURE, ...NOT_CHECKED, ...known };
				return { ...item, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** Whether other people can have written it: a ticket and the default branch's repair are the factory's own. */
export function isFromGitHub({ kind }: Pick<Item, "kind">): boolean {
	return kind === "issue" || kind === "pull";
}

/** A piece of work's row. */
export type ItemLine = RowOf<ColumnsOf<typeof Items>>;

/** The sessions the loops asked for. A row stays after its end: a session of the factory's own may never write a ticket. */
export const FirstSessions = factoryPlugin.table("sessions", {
	version: 1,
	columns: {
		run: str(),
		factory: FactoryId,
		name: str(),
		key: str(),
		task: str<Task>(),
		title: str(),
		/** What the agent is told about the work, as JSON. */
		facts: str(),
		branch: json(noneOr(str()), { version: 1 }),
		head: json(noneOr(str()), { version: 1 }),
		folder: str(),
		/**
		 * `waiting` for a free place; `working`; `halting`, it works but shall stop, and nobody asks how it ended; `ended`,
		 * the engine doesn't know yet; `told`, it does, or need not.
		 */
		status: str<"waiting" | "working" | "halting" | "ended" | "told">(),
		/** Whether it waits for a person's answer: it takes no place meanwhile. */
		asking: bool(),
		/** How often it was told to go on after its model could not be reached. */
		retries: int(),
		/** Asked for by a "Run now" of a loop that is off: it starts all the same. */
		byHand: bool(),
		/** `""`: not made yet. */
		session: SessionId,
		ended: str<"" | "finished" | "failed" | "stopped">(),
		/** What its agent reported, as JSON; `""`: nothing. */
		report: str(),
	},
	key: ["run"],
	indexes: {
		by_factory: ["factory", "status", "run"],
		by_status: ["status", "run"],
		by_session: ["session", "run"],
	},
});

/**
 * Version 2: `env`, the names it starts everything under, as JSON; what its removal needs when its factory is gone
 * (`person`, `workspace`, `machine`, as the session was made); `over`, since when its work is done (0: it isn't);
 * `archived`, whether it left the lists.
 */
export const Sessions = evolveTable(FirstSessions, (t) =>
	t
		.add("env", str({ default: "{}" }))
		.add("person", str<PersonId>({ default: none() }))
		.add("workspace", str<WorkspaceId>({ default: none() }))
		.add("machine", str<MachineId>({ default: none() }))
		.add("over", int<EpochMs>({ default: NO_TIME }))
		.add("archived", bool({ default: false })),
);

/** A session's row. */
export type SessionLine = RowOf<ColumnsOf<typeof Sessions>>;

/** Every step a piece of work took, until its line goes from the Board. */
export const TakenSteps = factoryPlugin.table("steps", {
	version: 1,
	columns: {
		factory: FactoryId,
		name: str(),
		key: str(),
		at: EpochMs,
		/** Its place among the steps of one look at GitHub. */
		order: int(),
		from: str<WorkState>(),
		to: str<WorkState>(),
		when: str(),
		only: str(),
		by: str<"person" | "agent" | "GitHub" | "factory">(),
		note: str(),
		/** `""`: no agent's step. */
		session: SessionId,
	},
	key: ["factory", "name", "key", "at", "order"],
});

/** A step a piece of work took. */
export type TakenStepLine = RowOf<ColumnsOf<typeof TakenSteps>>;

/** The questions the loops asked, until a tick was told the answer. */
export const FirstQuestions = factoryPlugin.table("questions", {
	version: 1,
	columns: {
		question: str(),
		factory: FactoryId,
		name: str(),
		repository: str(),
		key: str(),
		loop: str(),
		card: str<Card>(),
		title: str(),
		text: str(),
		choices: json(Texts, { version: 1 }),
		links: json(arr(obj({ label: str(), url: str() })), { version: 1 }),
		/** `""`: not answered yet. */
		answer: str(),
	},
	key: ["question"],
	indexes: { by_factory: ["factory", "question"] },
});

/** Version 2: what the card shows of the change: the session that built it (`""`: none), and its pictures. */
export const QuestionsWithPictures = evolveTable(FirstQuestions, (t) =>
	t.add("session", str<SessionId>({ default: none() })).add("seen", opt(json(StoredSeen, { version: 1 }))),
);

/** Version 3: its card (`""`: not raised yet), so that one about no piece of work can be taken back, too. */
export const Questions = evolveTable(QuestionsWithPictures, (t) =>
	t.add("request", str<RequestId>({ default: none() })),
);

/** A question's row. */
export type QuestionLine = RowOf<ColumnsOf<typeof Questions>>;
