// An engine that says what a test wrote down, in turn, and remembers what it was asked. `played-engine/` puts it in the
// place of the shipped one.

import { setTimeout as pause } from "node:timers/promises";
import type { Glance, Glanced } from "../engine/glance.ts";
import type { SetUp } from "../engine/provision.ts";
import type { OnGitHub } from "../engine/read-work.ts";
import type {
	CheckInput,
	CheckOutput,
	MachineWarning,
	RepositoriesOutput,
	TickInput,
	TickOutput,
	Warn,
} from "../engine/shapes.ts";
import type { Linking } from "../engine/skill-set.ts";
import { Trouble } from "../engine/trouble.ts";
import type { Engine } from "../engine-call.ts";
import type { Room } from "../room.ts";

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

	/** What a glance shows of every repository, and what it says of the allowance; and how often it was asked. */
	shows: Glance = { code: 0, review: 0, ship: 0, unlabelled: 0 };
	isAllowanceLow = false;
	glanced = 0;
	/** GitHub shows a glance none of them. */
	isHidden = false;
	/** GitHub gives a glance no answer. */
	isSilent = false;

	readonly glance = async (
		_run: unknown,
		{ repositories }: { readonly repositories: readonly string[] },
	): Promise<Glanced> => {
		this.glanced += 1;
		if (this.isSilent) throw new Trouble("GitHub gave no answer.", { retry: true });
		return {
			isLow: this.isAllowanceLow,
			seen: new Map(this.isHidden ? [] : repositories.map((name) => [name, this.shows])),
		};
	};

	readonly check = async (_run: unknown, input: CheckInput): Promise<CheckOutput> => {
		this.checked.push(input);
		await this.#isAllowed(this.checkWaitsFor);
		if (this.warnings instanceof Trouble) throw this.warnings;
		return { isPublic: this.isPublic, warnings: this.warnings, machine: this.machine };
	};

	/** How long a card waits before it is shown. */
	waitsBeforeCards = 0;
	/** What a change touches that a person looks at. */
	touched: readonly string[] = [];
	readonly rulesTouched: Engine["rulesTouched"] = async () => this.touched;
	/** The rule files of a repository, by branch and name, such as `main:AGENTS.md`. */
	rules: Readonly<Record<string, string>> = {};
	readonly ruleText: Engine["ruleText"] = async (_run, _folder, base, file) => this.rules[`${base}:${file}`] ?? null;
	readonly askedFrom: Engine["askedFrom"] = ({ since }) => since + this.waitsBeforeCards;

	/** What GitHub says of an issue or a pull request. */
	github: OnGitHub | undefined;

	readonly onGitHub = async (): Promise<OnGitHub> => {
		if (this.github === undefined) throw new Trouble("GitHub said: Not Found");
		return this.github;
	};

	/** What the machine says of its room, or how it is measured. */
	machineRoom: Room | (() => Room) = { kind: "free" };

	readonly room = async (): Promise<Room> =>
		typeof this.machineRoom === "function" ? this.machineRoom() : this.machineRoom;

	/** How getting a folder ready ends, for every folder or by its path, and the folders that were. */
	setup: SetUp | ((folder: string) => Promise<SetUp>) = { kind: "none" };
	readonly prepared: string[] = [];

	readonly setUp = async (_run: unknown, folder: string): Promise<SetUp> => {
		this.prepared.push(folder);
		return typeof this.setup === "function" ? this.setup(folder) : this.setup;
	};

	/** Which repositories there are is said once this was allowed; and how often it was asked. */
	listWaitsFor: string | undefined;
	listAsked = 0;

	readonly repositories = async (): Promise<RepositoriesOutput> => {
		this.listAsked += 1;
		await this.#isAllowed(this.listWaitsFor);
		return this.listed;
	};

	/** The newest commit of every set of skills, or why it can't be had. */
	skillSet: string | Trouble = "a".repeat(40);

	newestSkillSet: Engine["newestSkillSet"] = async () => {
		if (this.skillSet instanceof Trouble) throw this.skillSet;
		return this.skillSet;
	};

	fetchSkillSet: Engine["fetchSkillSet"] = async (_run, root) => `${root}/set`;

	/** Which sets were linked for which session, and what each went without; a test may put the real links in its place. */
	readonly linked: Linking[] = [];
	without: readonly string[] | Trouble = [];
	linkSkillSets: Engine["linkSkillSets"] = async (_run, linking) => {
		this.linked.push(linking);
		if (this.without instanceof Trouble) throw this.without;
		return this.without;
	};
}

/** An answer with no work. */
export const NOTHING: TickOutput = { items: [], steps: [], actions: [], log: [], warnings: [] };
