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
	obj,
	opt,
	PersonId,
	type RequestId,
	type RowOf,
	SessionId,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { none } from "../shared/none.ts";
import { FactoryId, TicketId, type WorkState } from "./contract.ts";
import type { Task } from "./engine/shapes.ts";
import { StoredSeen } from "./item-tables.ts";
import { factoryPlugin } from "./plugin.ts";
import type { Card } from "./question.ts";
import { noneOr, Texts } from "./stored-values.ts";

const Location = obj({ machine: str<MachineId>(), folder: FolderColumn });
const Model = obj({
	provider: str<ProviderId>(),
	model: str<ModelId>(),
	thinking: str<ModelChoice["thinking"]>(),
});
const Failure = obj({ text: str(), at: EpochMs, retry: bool() });
const Warning = obj({ text: str(), url: opt(str()) });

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
export const FactoriesWithCheck = evolveTable(FactoriesWithChats, (t) => t.add("check", bool({ default: false })));

/** Version 5: no wish is checked any more. */
export const FactoriesWithoutCheck = evolveTable(FactoriesWithCheck, (t) => t.drop("check"));

/** Version 6: nobody sets how many agents work at once any more: the machine's room says. */
export const FactoriesByRoom = evolveTable(FactoriesWithoutCheck, (t) => t.drop("agents"));

/** Version 7: whether it was given its loop "Look back". */
export const Factories = evolveTable(FactoriesByRoom, (t) => t.add("gaveLookBack", bool({ default: false })));

/** A factory's row. */
export type FactoryLine = RowOf<ColumnsOf<typeof Factories>>;

/** A factory's loops. */
export const FirstLoops = factoryPlugin.table("loops", {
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

/** Version 2: nobody sets how often a loop looks. */
export const Loops = evolveTable(FirstLoops, (t) => t.drop("everyMinutes"));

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
export const RepositoriesWithRepair = evolveTable(RepositoriesWithPictures, (t) =>
	t
		.add("setupCause", str({ default: "" }))
		.add("setupFailedAt", int<EpochMs>({ default: NO_TIME }))
		.add("setupBase", str({ default: "" }))
		.add("setupRepair", str<TicketId>({ default: none() })),
);

/**
 * Version 5: the check alone asks whether the default branch is protected. What a loop said of it, the one warning that
 * leads to the branches' settings, goes: a loop that is off would keep it for ever.
 */
export const Repositories = evolveTable(RepositoriesWithRepair, (t) =>
	t.rows(({ warnings }) => ({
		warnings: Object.fromEntries(
			Object.entries(warnings).map(([mark, said]) => [
				mark,
				mark === "check" ? said : said.filter(({ url }) => !url?.endsWith("/settings/branches")),
			]),
		),
	})),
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
		 * is an answer, a session's end or a change to tell the engine, and what it starts waits until the loop is on.
		 * `soon`: work moved that it can take on, so it looks at `nextRunAt`, whatever GitHub's allowance has been used for.
		 */
		wanted: str<"" | "soon" | "told" | "hand">(),
		/** When it is due at the latest; 0: it is off. */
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
export const TicketsAsTheyAre = evolveTable(FirstTickets, (t) => t.add("asItIs", bool({ default: false })));

/** Version 3: there is no check any more that somebody could want to leave out. */
export const Tickets = evolveTable(TicketsAsTheyAre, (t) => t.drop("asItIs"));

/** A ticket's row. */
export type TicketLine = RowOf<ColumnsOf<typeof Tickets>>;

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
export const SessionsWithPlace = evolveTable(FirstSessions, (t) =>
	t
		.add("env", str({ default: "{}" }))
		.add("person", str<PersonId>({ default: none() }))
		.add("workspace", str<WorkspaceId>({ default: none() }))
		.add("machine", str<MachineId>({ default: none() }))
		.add("over", int<EpochMs>({ default: NO_TIME }))
		.add("archived", bool({ default: false })),
);

/**
 * Version 3: since when it has its place, which the next one on its machine waits for: since it was taken on, and again
 * since its session was made (0: before this).
 */
export const Sessions = evolveTable(SessionsWithPlace, (t) => t.add("madeAt", int<EpochMs>({ default: NO_TIME })));

/** A session's row. */
export type SessionLine = RowOf<ColumnsOf<typeof Sessions>>;

/** Every step a piece of work took, until its line goes from the Board. */
export const FirstTakenSteps = factoryPlugin.table("steps", {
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

/** Version 2: what a person wrote on the card (`""`: nothing). */
export const TakenStepsWithWords = evolveTable(FirstTakenSteps, (t) => t.add("words", str({ default: "" })));

/** Version 3: what a review found that GitHub didn't get (left out: nothing). */
export const TakenSteps = evolveTable(TakenStepsWithWords, (t) => t.add("found", opt(json(Texts, { version: 1 }))));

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
export const QuestionsWithRequest = evolveTable(QuestionsWithPictures, (t) =>
	t.add("request", str<RequestId>({ default: none() })),
);

/**
 * Version 4: what a person wrote on the card (`""`: nothing), and how far the answer is: `""`, there is none, or only its
 * words are written yet; `answered`; `late`, its card was taken back before the engine heard of it. And whether words
 * sent without a button decide.
 */
export const Questions = evolveTable(QuestionsWithRequest, (t) =>
	t
		.add("words", str({ default: "" }))
		.add("status", str<"" | "answered" | "late">({ default: "" }))
		.add("wordsDecide", bool({ default: false })),
);

/** A question's row. */
export type QuestionLine = RowOf<ColumnsOf<typeof Questions>>;

/** Whether a person answered: with a choice (`answer`), their own words, or both. */
export function isAnswered({ answer, status }: Pick<QuestionLine, "answer" | "status">): boolean {
	return answer !== "" || status !== "";
}
