// acme/shop with the plugin's part played: it stores what a tick returns, and a failed tick stores nothing.

import assert from "node:assert/strict";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { gzipSync } from "node:zlib";
import type { Program, Ran } from "../../engine/run.ts";
import type { Action, CardAnswer, Item, Loop, Run, Start, Ticket, TickInput, TickOutput } from "../../engine/shapes.ts";
import { tick } from "../../engine/tick.ts";
import { KNOWN_CARDS } from "./known-cards.ts";
import { PlayedGitHub, type PlayedIssue } from "./played-github.ts";
import { SETTINGS } from "./samples.ts";

export const PASS = {
	verdict: "pass",
	summary: "Adds the voucher and its tests.",
	findings: [],
	asked: [{ what: "A voucher lowers the total", done: true, how: "test_voucher" }],
	proof: [{ test: "test_voucher", fails_without: true }],
};

export const CHANGES = {
	verdict: "changes",
	summary: "The total can fall below zero.",
	findings: [
		{ file: "src/cart.py", line: 12, text: "An empty cart costs €-5.00.", blocking: true },
		{ file: "src/cart.py", text: "“total” would be a clearer name.", blocking: false },
	],
	asked: [{ what: "A voucher lowers the total", done: false, how: "an empty cart" }],
};

type Report = Readonly<Record<string, unknown>>;

export class Shop extends PlayedGitHub {
	settings: TickInput["settings"] = {
		...SETTINGS,
	};
	/** How a commit is made and sent, where a test plays that. */
	hands: Parameters<typeof tick>[3];
	/** The engine: that of the source, or a built one. */
	engine: typeof tick = tick;
	items: readonly Item[] = [];
	/** Every note of a step, and the log: everybody who sees the Board reads them. */
	readonly logged: string[] = [];
	tickets: readonly Ticket[] = [];
	/** The newest session of each piece of work. */
	readonly started = new Map<string, Start>();
	/** How often a tick waited for GitHub, and what happens there meanwhile. */
	waits = 0;
	onWait: () => void = () => {};
	#now = Date.parse("2026-12-22T10:00:00Z");
	minutesATick = 10;
	readonly #hasRealGit: boolean;
	/** Whether the loops are switched on. */
	loopIsOn = true;
	/** What a person said about whose turn it is. */
	first: readonly string[] = [];
	onHold: readonly string[] = [];
	/** What the plugin says of agents that wait for a person, and of the room on the disk. */
	room: Pick<TickInput, "asking" | "folders" | "working"> = {};
	loopsOn: readonly Loop[] = ["code", "review", "ship"];

	/** `realGit`: folders are made for real, from `openOrigin`. */
	constructor(test: TestContext, { realGit = false } = {}) {
		super();
		this.#hasRealGit = realGit;
		this.repository.isPrivate = true;
		this.rest["user/repos?affiliation=owner,collaborator,organization_member&per_page=100"] = [[]];
		test.after(() => this.remove());
	}

	/** Issues #20 and on, `count` of them, each with a title of its own. */
	addWishes(count: number): readonly PlayedIssue[] {
		return Array.from({ length: count }, (_, index) =>
			this.addIssue({ number: 20 + index, title: `Wish ${20 + index}` }),
		);
	}

	async tick(loop: Loop, given: Partial<Pick<TickInput, "runs" | "answers">> = {}): Promise<TickOutput> {
		this.#now += this.minutesATick * 60 * 1000;
		const { settings, items, tickets, loopIsOn, loopsOn, first, onHold } = this;
		const now = new Date(this.#now).toISOString();
		this.clockSays = now;
		const input = {
			repository: "acme/shop",
			folder: this.clone,
			loop,
			loopIsOn,
			loopsOn,
			now,
			settings,
			items,
			tickets,
			first,
			onHold,
			...this.room,
		};
		const wait = async () => {
			this.waits += 1;
			this.onWait();
		};
		const output = await this.engine(this.start, { ...input, runs: [], answers: [], ...given }, wait, this.hands);

		this.items = output.items;
		this.logged.push(...output.log, ...output.steps.map(({ note }) => note));
		for (const action of output.actions) {
			if (action.type === "start") this.started.set(action.key, action);
			if (action.type !== "ask") continue;
			const kind = `${action.card}: ${action.choices.join(" | ")}`;
			assert.ok(KNOWN_CARDS.includes(kind), `A new kind of card: ${kind}. See known-cards.ts.`);
		}
		return output;
	}

	/** The newest session of this work ends, and its loop is due. */
	finish(
		loop: Loop,
		work: number | string,
		report: Report | null = null,
		change: Partial<Run> = {},
	): Promise<TickOutput> {
		const start = this.started.get(keyOf(work));
		if (start === undefined) throw new Error(`No session was started for ${work}`);
		const { key, task, head } = start;
		return this.tick(loop, { runs: [{ key, task, head, ended: "finished", report, ...change } as Run] });
	}

	answer(loop: Loop, work: number | string, card: CardAnswer["card"], answer: string): Promise<TickOutput> {
		return this.tick(loop, { answers: [{ key: keyOf(work), card, answer }] });
	}

	item(work: number | string): Item {
		const found = this.items.find(({ key }) => key === keyOf(work));
		if (found === undefined) throw new Error(`There is no item for ${work}`);
		return found;
	}

	/** Without the folder of this test run and what is made from it and from a branch's name, for snapshots. */
	shown<T>(value: T): T {
		const text = JSON.stringify(value)
			.replaceAll(this.folder, "/work")
			.replace(/"FACTORY_PORT":"\d{5}"/g, '"FACTORY_PORT":"20000"')
			.replace(/([-_])[0-9a-f]{8}"/g, '$1own"');
		return JSON.parse(text);
	}

	/** The commit git itself finds on a branch at GitHub, where a test plays that. */
	onRemote: string | null = null;

	readonly start = async (program: Program): Promise<Ran> => {
		if (program.program === "gh" || this.#hasRealGit || program.args[0] === "--version") return this.run(program);
		const asksGitHub = this.onRemote !== null && program.args.includes("ls-remote");
		return asksGitHub ? { code: 0, stdout: `${this.onRemote}\trefs/heads/it\n`, stderr: "" } : played(program);
	};
}

export function kinds({ actions }: TickOutput): readonly Action["type"][] {
	return actions.map(({ type }) => type);
}

/** The session the tick starts. */
export function startOf({ actions }: TickOutput): Start {
	const start = actions.find((action) => action.type === "start");
	assert.ok(start?.type === "start", JSON.stringify(actions));
	return start;
}

/** A clone that is there and does whatever git is asked for. */
function played({ program, args }: Program): Ran {
	const line = [program, ...args].join(" ");
	// What this machine knows of its owner: nothing.
	if (line.includes('echo "end here" sh')) return { code: 0, stdout: "end here\n", stderr: "" };
	// No word of its default branch: none, packed.
	if (line.includes("words=")) return { code: 0, stdout: `0\n${gzipSync("").toString("base64")}\n`, stderr: "" };
	if (line.includes("get-url")) return { code: 0, stdout: "https://github.com/acme/shop.git\n", stderr: "" };
	return { code: 0, stdout: line.includes("--get") ? "known\n" : "", stderr: "" };
}

function keyOf(work: number | string): string {
	return `acme/shop#${work}`;
}

/** Where the engine puts the folders of its sessions. */
export function placeOf(github: PlayedGitHub, name: string): string {
	return join(github.folder, ".factory-worktrees", "acme", "shop", name);
}
