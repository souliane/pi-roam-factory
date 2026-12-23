// An engine that says what a test wrote down, in turn, and remembers what it was asked. `played-engine/` puts it in the
// place of the shipped one.

import { setTimeout as pause } from "node:timers/promises";
import type { CodeLook, Look, Proposal, TextFile } from "../engine/code-repository.ts";
import type { SetUp } from "../engine/provision.ts";
import type { OnGitHub } from "../engine/read-work.ts";
import type { Copy } from "../engine/settings-copy.ts";
import type {
	CheckInput,
	CheckOutput,
	MachineWarning,
	RepositoriesOutput,
	TickInput,
	TickOutput,
	Warn,
} from "../engine/shapes.ts";
import type { SetSkill, SkillSet } from "../engine/skill-set.ts";
import type { GivenSkill, SkillWish } from "../engine/skills-for.ts";
import { Trouble } from "../engine/trouble.ts";
import type { Engine } from "../engine-call.ts";
import type { Full } from "../room.ts";

/** What it says at one tick. */
export type Say = {
	readonly answer?: TickOutput;
	/** It fails in its own words. */
	readonly trouble?: { readonly text: string; readonly retry: boolean };
	/** It has a fault. */
	readonly fault?: string;
	/** It answers once this was allowed. */
	readonly waitFor?: string;
};

/** A tick it was asked for. `at`: whether it began or ended. */
export type Asked = { readonly input: TickInput; readonly at: "start" | "end"; readonly turn: number };

export class PlayedAnswers implements Engine {
	/** The ticks so far. */
	readonly asked: Asked[] = [];
	readonly checked: CheckInput[] = [];
	/** What every check says from now on. */
	warnings: readonly Warn[] | Trouble = [];
	machine: MachineWarning | null = null;
	/** Every check answers once this was allowed. */
	checkWaitsFor: string | undefined;

	/** Whether a check finds the repository to be public. */
	isPublic = false;
	listed: RepositoriesOutput = { repositories: [] };
	readonly #allowed = new Set<string>();
	#says: readonly Say[] = [];
	#turn = 0;
	#over = false;

	/** Its answers from now on, in turn; the last one repeats. */
	says(...answers: readonly Say[]): void {
		this.#says = answers;
		this.#turn = 0;
	}

	/** Lets every answer that waits go: nothing may wait on after its test. */
	end(): void {
		this.#over = true;
	}

	/** Lets an answer with `waitFor: name` go. */
	allow(name: string): void {
		this.#allowed.add(name);
	}

	async #isAllowed(name: string | undefined): Promise<void> {
		while (name !== undefined && !this.#allowed.has(name) && !this.#over) await pause(20);
	}

	readonly tick = async (_run: unknown, input: TickInput): Promise<TickOutput> => {
		const say = this.#says[Math.min(this.#turn, this.#says.length - 1)] ?? {};
		this.#turn += 1;
		const turn = this.#turn;
		this.asked.push({ input, at: "start", turn });
		await this.#isAllowed(say.waitFor);
		this.asked.push({ input, at: "end", turn });
		if (say.trouble !== undefined) throw new Trouble(say.trouble.text, say.trouble);
		if (say.fault !== undefined) throw new TypeError(say.fault);
		return say.answer ?? NOTHING;
	};

	readonly check = async (_run: unknown, input: CheckInput): Promise<CheckOutput> => {
		this.checked.push(input);
		await this.#isAllowed(this.checkWaitsFor);
		if (this.warnings instanceof Trouble) throw this.warnings;
		return { isPublic: this.isPublic, warnings: this.warnings, machine: this.machine };
	};

	/** What GitHub says of an issue or a pull request. */
	github: OnGitHub | undefined;

	readonly onGitHub = async (): Promise<OnGitHub> => {
		if (this.github === undefined) throw new Trouble("GitHub said: Not Found");
		return this.github;
	};

	/** Why the machine is full; `undefined`: it has room. */
	full: Full | undefined;

	readonly fullness = async (): Promise<Full | undefined> => this.full;

	/** How getting a folder ready ends, for every folder or by its path, and the folders that were. */
	setup: SetUp | ((folder: string) => Promise<SetUp>) = { kind: "none" };
	readonly prepared: string[] = [];

	readonly setUp = async (_run: unknown, folder: string): Promise<SetUp> => {
		this.prepared.push(folder);
		return typeof this.setup === "function" ? this.setup(folder) : this.setup;
	};

	readonly repositories = async (): Promise<RepositoriesOutput> => this.listed;

	/** The copies of settings in the folder of every test, by their factory; or why none can be written. */
	copies: Map<string, Copy> | Trouble = new Map();

	/** Why nothing can be written, though the folder can be read. */
	notWritten: Trouble | undefined;
	/** Where the last copy was written. */
	copiedTo = "";

	readonly writeCopy = async (_run: unknown, root: string, copy: Copy): Promise<void> => {
		if (this.notWritten !== undefined) throw this.notWritten;
		this.copiedTo = root;
		if (this.copies instanceof Trouble) throw this.copies;
		this.copies.set(copy.from, copy);
	};

	readonly newestCopy = async (_run: unknown, _root: string, but: readonly string[]): Promise<Copy | null> => {
		if (this.copies instanceof Trouble) throw this.copies;
		return [...this.copies.values()].findLast(({ from }) => !but.includes(from)) ?? null;
	};

	/** Every set of skills at its newest commit; a commit read once stays as it was. */
	skillSet: { readonly commit: string; readonly skills: readonly SetSkill[] } | Trouble = { commit: "", skills: [] };
	/** A commit that somebody else wrote. */
	notItsOwn = "";
	/** What a session gets, or why it can't; and what was asked for. */
	given: readonly GivenSkill[] | Trouble = [];
	readonly wished: SkillWish[] = [];

	readonly newestSkillSet = async (): Promise<string> => {
		if (this.skillSet instanceof Trouble) throw this.skillSet;
		return this.skillSet.commit;
	};

	readonly readSkillSet = async (_run: unknown, root: string, _name: string, commit: string): Promise<SkillSet> => {
		if (this.skillSet instanceof Trouble) throw this.skillSet;
		if (commit === this.notItsOwn) throw new Trouble("It isn't on the default branch.");
		return { commit, folder: `${root}/set`, skills: this.skillSet.skills };
	};

	readonly skillsFor = async (_run: unknown, wish: SkillWish): Promise<readonly GivenSkill[]> => {
		this.wished.push(wish);
		if (this.given instanceof Trouble) throw this.given;
		return this.given;
	};

	/** The repository with the factory's code: its files at a commit, or what looking at it comes to. */
	code: { readonly head: string; readonly files: readonly TextFile[] } | Trouble = { head: "c0", files: [] };
	/** What the answers about the code wait for. */
	codeWaits: Promise<void> = Promise.resolve();
	/** How often it was looked at. */
	looks = 0;
	/** Whether everybody can read the repository with the code. */
	codeIsPublic = false;
	/** Whether the pull request proposed last was merged or closed. */
	over = false;
	/** Every pull request proposed there. */
	readonly proposals: Proposal[] = [];

	readonly lookAtCode = async (_run: unknown, name: string, { known, proposed, which }: Look): Promise<CodeLook> => {
		this.looks += 1;
		await this.codeWaits;
		if (this.code instanceof Trouble) throw this.code;
		const { head, files } = this.code;
		const commit = { head, url: `https://github.com/${name}/commit/${head}` };
		return {
			commit,
			files: head === known ? null : files.filter(({ path }) => which(path)),
			over: this.over ? proposed : "",
			isPublic: this.codeIsPublic,
		};
	};

	readonly proposeCode = async (_run: unknown, name: string, proposal: Proposal): Promise<string> => {
		this.proposals.push(proposal);
		await this.codeWaits;
		return `https://github.com/${name}/pull/${this.proposals.length}`;
	};
}

/** An answer with no work. */
export const NOTHING: TickOutput = { items: [], steps: [], actions: [], log: [], warnings: [] };
