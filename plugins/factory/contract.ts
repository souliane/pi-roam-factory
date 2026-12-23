// The plugin's contract: one factory (`FactoryKind`) with its repositories, loops, tickets and board. Data only: every
// facet imports it.
//
// The engine (`engine/`) reads GitHub and decides, for one repository and one loop at a time; the rest of the plugin keeps
// what it answered. So the words of a work item's state are the engine's, and a page draws a state by its lane.

import {
	arr,
	type Brand,
	bool,
	defineSummary,
	EpochMs,
	editor,
	type IdOf,
	int,
	listOf,
	lit,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	type RequestId,
	SessionId,
	type Static,
	str,
	TypedPath,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { LocationInput, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { LocationOrNull, ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { codeMethods, codeState } from "./code-sync.ts";
import { copyMethods, copyState } from "./copy-sync.ts";
import { STATES, WORK_KINDS } from "./engine/shapes.ts";
import { messages } from "./messages.ts";
import { pictureMethods, SeenPages } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import { RepositoryName } from "./repository-name.ts";
import { skillMethods, skillState } from "./skill-sync.ts";
import { stepMethods, stepState } from "./steps.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";
export { RepositoryName } from "./repository-name.ts";

/**
 * The loops the engine knows, in the order a page shows them: `code` builds labelled issues and tickets, `review` reviews
 * pull requests, `ship` repairs the factory's own pull requests and merges them.
 */
export const LOOPS = ["code", "review", "ship"] as const;

/** A loop's id. */
export const LoopId = str({ min: 1, max: 100 });

/** Which loops a preset switches on; every other loop goes off. */
export const PRESETS = [
	{ preset: "working", loops: ["code", "review", "ship"] },
	{ preset: "reviews", loops: ["review"] },
	{ preset: "off", loops: [] },
] as const satisfies readonly { preset: string; loops: readonly (typeof LOOPS)[number][] }[];

/** A preset's id. */
export const PresetId = str({ min: 1, max: 100 });

/** How a pull request that is ready gets merged: a card asks first, or the factory merges it. */
export const MergeRule = oneOf("ask", "by-itself");

export const AgentCount = int({ min: 1, max: 10 });
export const Tries = int({ min: 1, max: 5 });
/** How often a loop looks, in minutes. */
export const Minutes = int({ min: 1, max: 1440 });
export const Label = str({ min: 1, max: 50 });
export const KeepDays = int({ min: 0, max: 365 });
export const PrivateWords = arr(str({ min: 1, max: 100 }), { max: 200 });
/** What an agent is told. */
export const Instruction = str({ min: 1, max: 20_000 });

/** What people set, for every repository of this factory. */
export const Settings = obj({
	/** The machine, and the folder that holds the clones; `null`: not chosen yet, and no loop runs. */
	location: LocationOrNull,
	/** The model of the sessions the factory starts; `null`: what a new session here starts with. */
	model: ModelChoiceOrNull,
	/** How many of the factory's sessions may work at once, over all repositories. */
	agents: AgentCount,
	/** How often one piece of work is tried before the factory says it is stuck. */
	tries: Tries,
	merge: MergeRule,
	/** Whether an agent looks at a wish before one builds it: is it still needed, is there a better way. */
	check: bool(),
	/** The label of the issues the factory builds. */
	label: Label,
	/** How many days the sessions of finished work are kept before they are deleted for good; 0: not at all. */
	keepDays: KeepDays,
	/** Words that never get into a public repository, such as the names of clients. */
	privateWords: PrivateWords,
	/** Whether chats in the project it lives in hand their work to it and can't change code themselves. */
	chatsHandOver: bool(),
});

/** What people set (see `Settings`). */
export type Settings = Static<typeof Settings>;

/** A change of settings: each field given replaces its own, each left out is kept. */
export const SettingsChange = obj({
	location: opt(LocationInput),
	model: opt(ModelChoiceOrNull),
	agents: opt(AgentCount),
	tries: opt(Tries),
	merge: opt(MergeRule),
	check: opt(bool()),
	label: opt(Label),
	keepDays: opt(KeepDays),
	privateWords: opt(PrivateWords),
	chatsHandOver: opt(bool()),
});

/** A change of settings (see `SettingsChange`). */
export type SettingsChange = Static<typeof SettingsChange>;

/** Why something failed, in one plain sentence; `retry`: the factory tries again by itself. */
export const Failure = obj({ text: str(), at: EpochMs, retry: bool() });

/** Why something failed (see `Failure`). */
export type Failure = Static<typeof Failure>;

/** One loop, for every repository. How it went is told per repository (`LoopRun`). */
export const Loop = obj({
	loop: LoopId,
	on: bool(),
	everyMinutes: Minutes,
	/** What its sessions are told: the person's own text, else the shipped one. */
	instruction: str(),
	/** Whether `instruction` is the shipped text. */
	shipped: bool(),
});

/** One loop (see `Loop`). */
export type Loop = Static<typeof Loop>;

/** How a loop goes in one repository. */
export const LoopRun = obj({
	repository: RepositoryName,
	loop: LoopId,
	/** Whether it runs now. */
	running: bool(),
	/** When it last ended, well or not; `null`: never. */
	lastRunAt: union([EpochMs, nul()]),
	/** When it runs next; `null`: it is off. */
	nextRunAt: union([EpochMs, nul()]),
	/** What its last good run did, a sentence each; empty: nothing to do. */
	did: arr(str()),
	/** Why its last run failed; `null`: it went well. */
	failure: union([Failure, nul()]),
});

/** How a loop goes in one repository (see `LoopRun`). */
export type LoopRun = Static<typeof LoopRun>;

/** Something a person should look at, such as an unprotected default branch; `url`: where to change it. */
export const Warning = obj({ text: str(), url: opt(str()) });

/** Something a person should look at (see `Warning`). */
export type Warning = Static<typeof Warning>;

/** A repository the factory works on, and the last check of its setup: `gh` signed in and allowed to write, the clone there. */
export const Repository = obj({
	repository: RepositoryName,
	/** The clone's folder when it isn't `<the settings' folder>/<name>`; else `null`. */
	folder: union([str(), nul()]),
	/** Whether everybody can read it; `null`: not known yet. */
	public: union([bool(), nul()]),
	checking: bool(),
	/** `null`: never checked. */
	checkedAt: union([EpochMs, nul()]),
	/** Why the check failed; `null`: it went well. */
	failure: union([Failure, nul()]),
	warnings: arr(Warning),
	/** What its check found of the machine the agents work on, the same for each repository; `null`: nothing. */
	machine: union([obj({ text: str(), details: arr(str()) }), nul()]),
	/** Whether the pictures of a review go onto its pull request, too. Off in a public one until somebody switches it on. */
	picturesOnGitHub: bool(),
});

/** A repository the factory works on (see `Repository`). */
export type Repository = Static<typeof Repository>;

/** The repositories the person signed in on the machine may write to, to pick from (`findRepositories`). */
export const Catalog = obj({
	reading: bool(),
	/** `null`: never read. */
	readAt: union([EpochMs, nul()]),
	failure: union([Failure, nul()]),
	repositories: arr(obj({ repository: RepositoryName, public: bool(), archived: bool(), fork: bool() })),
});

/** The repositories to pick from (see `Catalog`). */
export type Catalog = Static<typeof Catalog>;

/** A ticket's id. */
export type TicketId = Brand<string, "souliane.factory.ticket">;
export const TicketId = str<TicketId>();

/** A job for several repositories at once, written here and never posted on GitHub: one piece of work in each. */
export const Ticket = obj({
	ticket: TicketId,
	title: str(),
	text: str(),
	createdAt: EpochMs,
	/** Who wrote it: a person's or a session's name. */
	by: str(),
	repositories: arr(RepositoryName),
	asItIs: bool(),
});

/** A ticket (see `Ticket`). */
export type Ticket = Static<typeof Ticket>;

/** A new ticket's fields: what a page and the agents' tool take. */
export const NEW_TICKET = {
	title: str({ min: 1, max: 200 }),
	text: str({ min: 1, max: 20_000 }),
	/** Which of the factory's repositories: named ones, the public ones, or every one. */
	repositories: union([arr(RepositoryName, { min: 1, max: 200 }), lit("public"), lit("all")]),
};

/** What a new ticket says. */
export const NewTicket = obj({
	...NEW_TICKET,
	/** Built as it is, without a look at it first (`Settings.check`). Only the page offers it. */
	asItIs: opt(bool()),
});

/** What a new ticket says (see `NewTicket`). */
export type NewTicket = Static<typeof NewTicket>;

/** The state of a piece of work, as the engine names it. */
export const WorkState = oneOf(...STATES);

/** The state of a piece of work (see `WorkState`). */
export type WorkState = Static<typeof WorkState>;

/** The Board's columns, in order: waiting for a person, being worked on, waiting for GitHub or a free agent, done. */
export const LANES = ["you", "working", "github", "done"] as const;

/** A column of the Board (see `LANES`). */
export type Lane = (typeof LANES)[number];

const LANE_OF: Record<WorkState, Lane> = {
	found: "github",
	asked: "you",
	checking: "working",
	"asked-to-build": "you",
	building: "working",
	proposed: "github",
	reviewing: "working",
	findings: "github",
	fixing: "working",
	ready: "github",
	"asked-to-merge": "you",
	merging: "github",
	merged: "done",
	stuck: "you",
	declined: "done",
	closed: "done",
};

/** The Board's column of a piece of work: its state's, unless its session waits. */
export function laneOf({ state, waits }: Pick<WorkItem, "state" | "waits">): Lane {
	// A skill that is missing is for a person to put right.
	if (waits === "answer" || waits === "skills") return "you";
	return waits === null ? LANE_OF[state] : "github";
}

/** Why the whole factory stands still, such as an allowance that is used up, and until when, if that is known. */
export const Pause = obj({ text: str(), until: union([EpochMs, nul()]) });

/** Why the whole factory stands still (see `Pause`). */
export type Pause = Static<typeof Pause>;

/**
 * What a piece of work's session waits for: a free place among the agents, its loop to be switched on, the machine to
 * have room, a skill it has to read, or a person's answer in the session (its own question, not one of `WorkItem.request`); `null`: nothing.
 */
export const Waits = union([oneOf("place", "off", "busy", "setup", "skills", "answer"), nul()]);

/** One line of the Board: an issue, a pull request, or a ticket's work in one repository. */
export const WorkItem = obj({
	repository: RepositoryName,
	/** Unique in its repository. */
	key: str({ min: 1, max: 300 }),
	kind: oneOf(...WORK_KINDS),
	/** Its number on GitHub; `null`: a ticket's work, or the default branch's. */
	number: union([int({ min: 1 }), nul()]),
	title: str(),
	/** Whoever wrote it, its title too, may not write to the repository. People see the title, a chat's agent doesn't. */
	isByOutsider: bool(),
	/** Its page on GitHub; `null`: it has none yet. */
	url: union([str(), nul()]),
	/** The ticket it belongs to: the Board shows a ticket's lines together. */
	ticket: union([TicketId, nul()]),
	state: WorkState,
	/** Since when it is in this state. */
	since: EpochMs,
	/** Why it is where it is, one plain sentence; may be empty. */
	note: str(),
	waits: Waits,
	/** While it waits for the machine how full that is, for a skill why that can't be loaded, in words; else `null`. */
	busy: union([str(), nul()]),
	/** What finished work left behind that is still to go, or that can't go, one plain sentence; `null`: nothing. */
	leftovers: union([str(), nul()]),
	/** What its sessions cost so far, in US dollars; `null`: not known. */
	cost: union([num({ min: 0 }), nul()]),
	/** The session that built it, or repairs it. */
	building: union([SessionId, nul()]),
	/** The session of its newest review. */
	review: union([SessionId, nul()]),
	/** The open question about it, answered in the Inbox or right here. */
	request: union([str<RequestId>(), nul()]),
	/** What its newest review saw of the pages it changes, before and after; empty: nothing. */
	seen: SeenPages,
});

/** One line of the Board (see `WorkItem`). */
export type WorkItem = Static<typeof WorkItem>;

/** A piece of work: by its number on GitHub, or by its key where it has none. */
export const WORK_ASKED = {
	repository: RepositoryName,
	number: opt(int({ min: 1 })),
	key: opt(str({ min: 1, max: 300 })),
};

/** A piece of work (see `WORK_ASKED`). */
export const WorkAsked = obj(WORK_ASKED);

export type WorkAsked = Static<typeof WorkAsked>;

/** What a new factory starts with. */
export const NewFactory = obj({
	/** Left out: the folder new sessions here start in, when there is one. */
	location: opt(LocationInput),
	repositories: opt(arr(RepositoryName, { max: 200 })),
	/** Which loops run from the start; left out: none. */
	preset: opt(PresetId),
	/** What its agents think with; left out: Pi's default for new sessions. */
	model: opt(ModelChoice),
});

/** A factory's row in Pi's lists: figures only, since whoever sees the row sees them. */
export const FactorySummary = defineSummary({
	version: 1,
	schema: obj({
		/** Pieces of work that wait for a person. */
		waiting: int({ min: 0 }),
		/** Pieces of work an agent is on. */
		working: int({ min: 0 }),
		/** Loops that failed at their last run, in any repository. */
		failing: int({ min: 0 }),
	}),
	fields: ["waiting", "working", "failing"],
});

/** What a factory's row says (see `FactorySummary`). */
export type FactorySummary = Static<typeof FactorySummary.schema>;

/** The factory: its repositories, the loops that work on them, its tickets and its board. A new one has every loop off. */
export const FactoryKind = factoryPlugin.thing("factory", {
	version: 9,
	make: { atLeast: editor, for: "people" },
	input: NewFactory,
	summary: FactorySummary,
	state: {
		settings: Settings,
		/** Every loop, in the order to show them. */
		loops: arr(Loop),
		/** The preset whose loops are the ones that are on; `null`: another mix. */
		preset: union([PresetId, nul()]),
		/** Why nothing goes on anywhere for now; `null`: it does. */
		pause: union([Pause, nul()]),
		/** By name. */
		repositories: arr(Repository),
		/** Every loop in every repository. */
		runs: arr(LoopRun),
		catalog: Catalog,
		/** The newest first. */
		tickets: listOf(Ticket),
		/** The Board's lines, whole, the newest `since` first. */
		board: listOf(WorkItem),
		/** How much waits, goes on and fails: its row's summary, for who may read it. */
		figures: FactorySummary.schema,
		...stepState,
		...codeState,
		...copyState,
		...skillState,
	},
	methods: {
		/** Switches the loops on that the preset names, and every other one off. */
		choosePreset: method(obj({ preset: PresetId })),
		switchLoop: method(obj({ loop: LoopId, on: bool() })),
		/** Runs a loop soon in one repository or in all, also one that is off; answers at once. */
		runNow: method(obj({ loop: LoopId, repository: opt(RepositoryName) })),
		/** Checks a repository's setup; answers at once, `repositories` tells the result. */
		checkRepository: method(obj({ repository: RepositoryName })),
		/** Reads which repositories there are to pick from; answers at once, `catalog` tells the result. */
		findRepositories: method(),
		/** How it stands, as Markdown for an agent; refused to the sessions it started itself. */
		status: method(obj({}), obj({ text: str() })),
		/** One piece of work whole, with what GitHub says of it, as Markdown for an agent; refused as `status` is. */
		work: method(WorkAsked, obj({ text: str() })),
		/** Another try where a card asks for it, or of a repository's setup when neither number nor key is given. */
		tryAgain: method(WorkAsked),
		/** Stops the agent that works on it now. */
		stop: method(WorkAsked),
		createTicket: method(NewTicket, obj({ ticket: TicketId, repositories: arr(RepositoryName) })),
		/** Ends a ticket: what isn't merged yet is worked on no more. Pull requests stay as they are. */
		closeTicket: method(obj({ ticket: TicketId })),
		/** Adds a repository and checks its setup; `folder`: its clone, left out: below the settings' folder. */
		addRepository: method(obj({ repository: RepositoryName, folder: opt(TypedPath) })),
		/** Takes a repository off the list, with its lines on the Board. GitHub and the clone stay as they are. */
		removeRepository: method(obj({ repository: RepositoryName })),
		changeRepository: method(obj({ repository: RepositoryName, picturesOnGitHub: bool() })),
		changeSettings: method(SettingsChange, Settings),
		/** Changes how often a loop runs, or its instruction; `instruction: null`: back to the shipped text. */
		changeLoop: method(
			obj({ loop: LoopId, everyMinutes: opt(Minutes), instruction: opt(union([Instruction, nul()])) }),
		),
		...stepMethods,
		...codeMethods,
		...copyMethods,
		...skillMethods,
		...pictureMethods,
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: [
				"settings",
				"loops",
				"preset",
				"pause",
				"repositories",
				"runs",
				"catalog",
				"tickets",
				"board",
				"status",
				"steps",
				"code",
				"copy",
				"skillSets",
				"skillFits",
				"figures",
				"picture",
			],
			atLeast: viewer,
		},
		/** What agents may do: a person tells one to write a ticket, or to look after what is there. */
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "createTicket", "work", "tryAgain", "stop"],
			atLeast: participant,
		},
		switch: {
			label: messages.message("tickSwitch"),
			for: "people",
			gives: ["write", "choosePreset", "switchLoop", "runNow", "checkRepository", "findRepositories", "closeTicket"],
			atLeast: participant,
		},
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: [
				"switch",
				"addRepository",
				"removeRepository",
				"changeRepository",
				"changeSettings",
				"changeLoop",
				"changeStep",
				"followCode",
				"lookAtCode",
				"proposeCode",
				"before",
				"leaveBefore",
				"addSkillSet",
				"removeSkillSet",
				"lookAtSkillSet",
				"takeNewerSkills",
				"changeSkillFits",
				"orderSkillSets",
			],
			atLeast: editor,
		},
	},
});

/** A factory's id. */
export type FactoryId = IdOf<typeof FactoryKind>;

/** A factory's id as a schema. */
export const FactoryId = str<FactoryId>();
