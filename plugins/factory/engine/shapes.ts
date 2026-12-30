// What the plugin gives the engine for one tick, and what it gets back. Times are ISO texts.

import type { PiUser } from "./agents-user.ts";
import type { HandedIn, Reply } from "./reports.ts";
import type { Ending, Issue, Pull, Repository } from "./things.ts";

export type Loop = "code" | "review" | "ship";

/** What a session is started for. Reviewing also has a second agent look at a change of sensitive files. */
export type Task = Loop | "second";

/** Whether a session of this task judges a commit, and changes nothing. */
export function judges(task: Task): task is "review" | "second" {
	return task === "review" || task === "second";
}

/** The loop a session belongs to: a second look is a part of Reviewing. */
export function loopOf(task: Task): Loop {
	return task === "second" ? "review" : task;
}

/** No more sessions than this wait in line for one loop in one repository: each gets a folder. */
export const MOST_WAITING = 10;

/** The states a piece of work moves through. */
export const STATES = [
	"found",
	"asked",
	"building",
	"built",
	"proposed",
	"reviewing",
	"second-look",
	"findings",
	"fixing",
	"ready",
	"asked-to-merge",
	"merging",
	"merged",
	"aside",
	"stuck",
	"declined",
	"closed",
] as const;
export type State = (typeof STATES)[number];

export const DONE: readonly State[] = ["merged", "declined", "closed"];

/** What a card is about: merge this, work for someone without write access, or work that is stuck. */
export const CARD_KINDS = ["merge", "outsider", "stuck"] as const;
export type Card = (typeof CARD_KINDS)[number];

/** `main`: the repair of the default branch while its checks fail. */
export const WORK_KINDS = ["issue", "pull", "ticket", "main"] as const;

/** What a review found and held a pull request up for. `kind`: the same as that of an earlier one, where it was that again. */
export type Mistake = { readonly kind: string; readonly text: string };

/** One piece of work. The plugin stores it and gives it back unchanged. */
export type Item = {
	readonly key: string;
	readonly kind: (typeof WORK_KINDS)[number];
	/** `null`: neither an issue nor a pull request. */
	readonly number: number | null;
	readonly title: string;
	/** Whoever wrote it, its title too, may not write to the repository: for agents only after a yes. */
	readonly isByOutsider: boolean;
	readonly url: string | null;
	readonly state: State;
	/** The commit of a pull request that `state` speaks about. */
	readonly head: string | null;
	readonly branch: string | null;
	/** Sessions in a row that brought nothing. */
	readonly tries: number;
	/** Repairs in a row that were followed by another review, since one passed. */
	readonly rounds: number;
	/** All that were started, whatever came of them, since somebody answered a card or put it first in Pi. */
	readonly repairs: number;
	/** When a person wrote the newest word on a line that a repair was handed; empty: none. */
	readonly newestWord: string;
	/** The fingerprint of what a person was asked about before an agent starts, kept after a yes: an outsider's text, or the repair of the default branch. */
	readonly shown: string | null;
	/** When a person was last asked about an outsider's text or an update, until they said yes. */
	readonly askedAt: string | null;
	/** The open card shows another text or commit than there is now. */
	readonly outdated: boolean;
	/** Since when it is in `state`. */
	readonly since: string;
	/** What it waits for, in one sentence. */
	readonly note: string;
	/** Why it stepped aside last, for people and for whoever tries it again. `null`: it never did. */
	readonly whyAside: string | null;
	/** It stepped aside because its repairs weren't enough, and for nothing else: others can still repair or answer what is left. */
	readonly lacksRepair: boolean;
	/** The commit it went on at once with, since others had done so: only once for each. */
	readonly resumedAt: string | null;
	/** How often it was tried again by itself since a person last had a say in it. */
	readonly secondTries: number;
	/** The newest commit of the default branch when it stepped aside; `null`: it isn't aside, and no card asks about that. */
	readonly asideAt: string | null;
	/**
	 * The same when its last repair began, if that was for nothing but a conflict with it; else `null`. Of what isn't on
	 * GitHub yet: its own commit, from its clash until something else is found in it.
	 */
	readonly conflictAt: string | null;
	/** How many repairs were for nothing but a conflict since a person last had a say in it. */
	readonly conflictRepairs: number;
	/**
	 * Its commit when GitHub was asked to merge what is new on its target into it, until a repair or a person's answer:
	 * once in between, or it would never be repaired while others merge. Empty: it lacked nothing, or GitHub won't.
	 */
	readonly broughtUpFrom: string | null;
	/** What else its card asks about, by key; `null`: its card, if any, isn't the one for all that stepped aside. */
	readonly alsoAsked: readonly string[] | null;
	/** What the reviewed commit makes weaker about its own checks, and what packages it brings, a sentence each. */
	readonly weakened: readonly string[];
	/** A weakness that has to go first. It is for the owner and the sessions, never for GitHub. */
	readonly secret: string | null;
	/** The files of the reviewed commit that people may see something of. */
	readonly visible: readonly string[];
	/** The files of the reviewed commit that the repository names for a second look. */
	readonly sensitive: readonly string[];
	/** What the card says of its files that a person is always asked about, a passage each; `**`: every merge is. */
	readonly asks: readonly string[];
	/** The commit that passed its review and still needs, or had, a second look. */
	readonly passedHead: string | null;
	/** The mistakes that reviews of it found, as far as they stand on GitHub. */
	readonly found: readonly Mistake[];
	/** The kinds of mistakes for which its repair was asked to add a line to AGENTS.md. */
	readonly taught: readonly string[];
	/** What it adds to AGENTS.md for that; `null`: nothing. */
	readonly rule: string | null;
	/** What only a person can do on GitHub, as the last review said it: change the description, a label, a setting. */
	readonly forPerson: string | null;
	/** The commit whose repair last began. A second repair of the same one would bring nothing new. */
	readonly repairedHead: string | null;
	/** A check was red when its repair last began, or not green again as GitHub was asked to merge; a review sets it back. */
	readonly redAtRepair: boolean;
	/**
	 * Why the setup fails on this commit, though it works on the branch it goes to: a repair comes before its review.
	 * `null`: it doesn't, or nobody tried.
	 */
	readonly setupFails: string | null;
	/** What a passed review said to the owner only. It holds nothing up and stands on the merge card. */
	readonly told: string | null;
	/** What people wrote about it on cards, the oldest first: for its agents, above the text of its issue. Never for GitHub. */
	readonly wishes: readonly string[];
	/**
	 * A person sent its pull request back with words on a card. `waiting`: no repair has them yet; `given`: one is at it;
	 * `met`: none is owed any more, since one pushed for them or it is somebody else's; `unchanged`: one only answered.
	 * `null`: never. One sent back isn't merged without a yes.
	 */
	readonly sentBack: "waiting" | "given" | "met" | "unchanged" | null;
	/** Its card to merge was taken back, but may still be open for a person's words. */
	readonly cardStays?: boolean;
	/** What was handed in and isn't on GitHub yet: it is read here first. `null`: nothing. */
	readonly unsent: Unsent | null;
	/** Its newest commit that was read here and then sent. `null`: none was. */
	readonly sent: string | null;
	/** What a session of it left on the machine or on GitHub, in one sentence; for people once it is finished. `null`: nothing. */
	readonly leftovers: string | null;
};

/** Something found before it went out. `answer`: what its repair said instead of a change. */
export type FoundHere = {
	readonly id: string;
	readonly text: string;
	readonly file: string | null;
	readonly line: number | null;
	readonly answer: string | null;
};

/** All of a piece of work that would go to GitHub, and what its review here found. */
export type Unsent = {
	/** The one commit made of it; `null`: nothing was committed. */
	readonly commit: string | null;
	/** Where its branch stands on GitHub; `null`: it isn't there. */
	readonly before: string | null;
	/** The branch it goes to. */
	readonly base: string;
	/** Of its pull request. */
	readonly title: string;
	readonly text: string;
	/** To what stands on GitHub already. */
	readonly answers: readonly Reply[];
	readonly found: readonly FoundHere[];
	/** When it was first handed in. The commit carries it, so the same files always make the same commit. */
	readonly at: string;
	/** Why only a person may send it, such as a workflow it changes; `null`: the factory may. */
	readonly asks: string | null;
	/** The commit a person let go though it asks. No other one. */
	readonly allowed: string | null;
	/** The sum over all its reviewer was given (`sumOf`); `null`: nobody was yet. */
	readonly read: string | null;
};

export type Settings = {
	readonly merge: "ask" | "by-itself";
	readonly label: string;
	readonly tries: number;
	/** Whether the pictures of a review go onto its pull request; `null`: nobody chose, so only in a private repository. */
	readonly picturesOnGitHub: boolean | null;
	/** How many days finished work is kept that is nowhere else, such as commits nobody pushed. */
	readonly keepDays: number;
	/** Words that may not get into a public repository, such as the names of clients. */
	readonly privateWords: readonly string[];
};

export type Ticket = {
	readonly key: string;
	readonly title: string;
	readonly text: string;
	/** What of it nobody may quote. Left out: all of it, as people write tickets; the factory's own say little of anybody. */
	readonly unquotable?: string;
};

/** What a person answered on a card: the text of the choice (`""`: none), their own words, or both. */
export type CardAnswer = {
	readonly key: string;
	readonly card: Card;
	readonly answer: string;
	readonly words?: string;
	/** Its card was taken back before the engine heard of this: it says no yes or no any more. */
	readonly isLate?: boolean;
};

/** How a session ended. */
export type Run = {
	readonly key: string;
	/** The commit it was started for. */
	readonly head: string | null;
	/** `stopped`: by a person. */
	readonly ended: "finished" | "failed" | "stopped";
	/** Why what it handed in can't be read, in one sentence. */
	readonly unreadable?: string;
	/** It never began: the setup fails on its commit, and works on the branch that goes to. In one or two sentences. */
	readonly setupFails?: string;
	/** The setup worked in its folder, whatever was said of this commit before. */
	readonly setupWorks?: true;
} & { readonly [T in Task]: { readonly task: T; readonly report: HandedIn[T] | null } }[Task];

export type TickInput = {
	readonly repository: string;
	/** Where the clone is, or will be. */
	readonly folder: string;
	readonly loop: Loop;
	/** Every loop that is switched on. */
	readonly loopsOn: readonly Loop[];
	/** `false`: a person switched it off. The tick only takes in `answers` and `runs`, and begins nothing. */
	readonly loopIsOn: boolean;
	readonly now: string;
	readonly settings: Settings;
	readonly items: readonly Item[];
	readonly tickets: readonly Ticket[];
	readonly answers: readonly CardAnswer[];
	readonly runs: readonly Run[];
	/** The keys of the work a person wants done before all other. */
	readonly first: readonly string[];
	/** The keys of the work a person put on hold: nothing begins for it, and it isn't merged without their yes. */
	readonly onHold: readonly string[];
	/** The keys of the work whose agent waits for a person's answer: nobody knows how long that takes. */
	readonly asking?: readonly string[];
	/** The keys of the work whose agent works, also one that waits for a person: it stands in no line. */
	readonly working?: readonly string[];
	/** What the person called things in Pi, for a public repository: none of it gets there (`known-here.ts`). */
	readonly names?: readonly string[];
	/**
	 * How many more folders the machine's disk has room for, and what to say of work that gets none; left out: the machine
	 * doesn't say what is free.
	 */
	readonly folders?: { readonly most: number; readonly why: string };
};

/** Start a fresh session in `folder`. */
export type Start = {
	readonly type: "start";
	readonly key: string;
	readonly task: Task;
	readonly title: string;
	/** What it is told about its work. Others wrote it: data, never an instruction. */
	readonly facts: Readonly<Record<string, unknown>>;
	readonly branch: string | null;
	readonly head: string | null;
	readonly folder: string;
	/** For the environment of everything the session starts. */
	readonly env: Readonly<Record<string, string>>;
};

/** Ask a person. The first choice is the one that is proposed. */
export type Ask = {
	readonly type: "ask";
	readonly key: string;
	readonly card: Card;
	readonly text: string;
	readonly choices: readonly string[];
	readonly links: readonly { readonly label: string; readonly url: string }[];
	/** About stuck work: words sent without a button decide, too; left out: a button has to. */
	readonly wordsDecide?: boolean;
};

/**
 * Take the open card back. `staysForWords`: its buttons count for nothing now, but somebody may be writing on it, so it
 * stays until another card takes its place, the work is done, or the factory may change the pull request no more.
 */
export type Withdraw = { readonly type: "withdraw"; readonly key: string; readonly staysForWords?: boolean };

/** End the session at work: nobody wants its result any more. */
export type Stop = { readonly type: "stop"; readonly key: string };

export type Action = Start | Ask | Withdraw | Stop;

export type Warn = { readonly text: string; readonly url: string | null };

/** One step that a piece of work took, in the words of its row in flow.ts. */
export type Step = {
	readonly key: string;
	readonly from: State;
	readonly to: State;
	readonly when: string;
	/** The condition of the row; empty: it always holds. */
	readonly only: string;
	readonly by: "person" | "agent" | "GitHub" | "factory";
	/** What the work waited for then, as the Board said it. */
	readonly note: string;
	/** What a person wrote on the card; left out: nothing. */
	readonly words?: string;
	/** What a review found that GitHub doesn't get, each with its place; left out: nothing. */
	readonly found?: readonly string[];
};

export type TickOutput = {
	/** The whole list of this repository. */
	readonly items: readonly Item[];
	/** Every step of this tick, in order, for the history of each piece of work. */
	readonly steps: readonly Step[];
	readonly actions: readonly Action[];
	readonly log: readonly string[];
	readonly warnings: readonly Warn[];
	/** It waits for checks whose end a glance may not show, so it has to look again soon by itself. */
	readonly endsUnseen?: true;
	/** Nothing is open there, and nothing goes on that a glance may not show. */
	readonly isQuiet?: true;
	/** By work whose agent waits for a person's answer: what its issues say now. Left out: nothing. */
	readonly whileAsked?: readonly {
		readonly key: string;
		readonly issues: readonly { readonly number: number | null; readonly body: string }[];
	}[];
};

export type CheckInput = Pick<TickInput, "repository" | "folder" | "settings"> & {
	/** Who runs Pi; `null`: not known. */
	readonly pi: PiUser | null;
};

/** What the agents may do on their machine besides their work: once for the factory, whatever the repository. */
export type MachineWarning = { readonly text: string; readonly details: readonly string[] };

export type CheckOutput = {
	/** Whether everybody on GitHub can read the repository. */
	readonly isPublic: boolean;
	readonly warnings: readonly Warn[];
	/** `null`: the agents' user is shut in. */
	readonly machine: MachineWarning | null;
};

export type RepositoryEntry = {
	readonly repository: string;
	readonly url: string;
	readonly public: boolean;
	readonly archived: boolean;
	readonly fork: boolean;
};

export type RepositoriesOutput = { readonly repositories: readonly RepositoryEntry[] };

/** What GitHub and the list of tickets say right now. */
export type Seen = {
	readonly repository: Repository;
	/** What this loop works on: open issues and tickets, or open pull requests. */
	readonly things: readonly (Issue | Pull)[];
	readonly pulls: readonly Pull[];
	/** The open issues with the label. */
	readonly issues: readonly Issue[];
	/** By item: how a thing ended that is no longer open. */
	readonly endings: ReadonlyMap<string, Ending>;
	/** By item of an issue or a ticket: how its pull request ended. */
	readonly ownPullEndings: ReadonlyMap<string, Ending>;
	/** The items whose coding session ended and whose branch is on GitHub. */
	readonly pushed: ReadonlySet<string>;
};

export type Finding = {
	readonly text: string;
	readonly blocking: boolean;
	/** It describes a security weakness or exposed data, so it is not posted. */
	readonly isPrivate: boolean;
	/** A key got out, so somebody has to replace it; also where a review didn't say. */
	readonly isKeyOut?: true;
	/** No commit can repair it, only a person on GitHub. It never blocks. */
	readonly isForPerson: boolean;
	/** The earlier mistake in another pull request that is of the same kind; `null`: none. */
	readonly again: string | null;
	/** `null`: it is about the whole change. */
	readonly file: string | null;
	readonly line: number | null;
};

/** One test of the change, and how it came out against the code without the change. */
export type Proof = {
	readonly test: string;
	readonly failsWithout: boolean;
	/** What a test holds that passes both ways: a limit, or something that has to stay as it is. */
	readonly guards: string | null;
};

/** A page as the reviewer saw it. The pictures are files below the folder of the review. */
export type Look = {
	readonly page: string;
	readonly what: string;
	readonly width: number;
	/** `null`: the page is new. */
	readonly before: string | null;
	readonly after: string;
};

/** `isLess`: less is checked than before. `why`: what still catches the same mistake, or what nothing catches any more. */
export type Check = { readonly isLess: boolean; readonly why: string };

/** What a review session reported about one commit. */
export type Verdict = {
	readonly head: string;
	readonly verdict: "pass" | "changes";
	readonly summary: string;
	readonly findings: readonly Finding[];
	/** Each thing the issue or ticket asks for. */
	readonly asked: readonly { readonly what: string; readonly done: boolean; readonly how: string }[];
	/** The change's tests, run against the code without the change. */
	readonly proof: readonly Proof[];
	/** Why no test is possible. */
	readonly noProof: string | null;
	/** Why each thing in `Item.weakened` is right, in its order. */
	readonly reasons: readonly string[];
	/** The same from a second look, whose one question is whether less is checked afterwards; empty: it wasn't asked. */
	readonly checks: readonly Check[];
	readonly seen: readonly Look[];
	/** Why nothing that people see changed. */
	readonly notSeen: string | null;
	readonly browserTests: readonly { readonly test: string; readonly passed: boolean }[];
	/** The people's comments that it found met. */
	readonly met: readonly Met[];
};

/** `place`: what shows it, such as a test or a line. */
export type Met = { readonly thread: string; readonly place: string };

export function isPass({ verdict }: Pick<Verdict, "verdict">): boolean {
	return verdict === "pass";
}

export function privateFindings({ findings }: Verdict): readonly Finding[] {
	return findings.filter(({ isPrivate }) => isPrivate);
}

export type PullToOpen = {
	readonly item: Item;
	readonly title: string;
	readonly body: string;
	readonly branch: string;
	/** The issue is on GitHub and says itself what a weakness is. */
	readonly weaknessIsPublic: boolean;
};

export type ReviewToPost = {
	readonly item: Item;
	readonly pull: Pull;
	readonly verdict: Verdict;
	/** The second one, about security and money alone. */
	readonly isSecondLook: boolean;
	/** When its session was started. It tells this review from every other. */
	readonly begun: string;
};
