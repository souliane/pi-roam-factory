// What a chat in a factory's project may still call: what reads, what hands work over, and what its helpers are run with. A
// list of what is open, like the fence of the factory's own sessions: a tool that a later Pi Roam or another plugin brings
// is closed until it stands here.

import {
	agentTool,
	BACKGROUND_CONTEXT,
	type Context,
	isChordError,
	reportError,
	sleep,
	Workspace,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { DocsToolsKind } from "@earendil-works/pi-roam/v1/docs";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SubagentToolsKind } from "@earendil-works/pi-roam/v1/subagents";
import { type HookApi, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { QUESTION_TOOLS } from "../inbox/contract.ts";
import type { Standing } from "./chat-rule.ts";
import { FactoryKind } from "./contract.ts";
import { wasAChat } from "./stored-standing.ts";

const OPEN: ReadonlySet<string> = new Set([
	"read",
	// Its nested calls come through this hook as well.
	"codemode",
	agentTool(ContextToolsKind.name, "search"),
	agentTool(ContextToolsKind.name, "read"),
	agentTool(DocsToolsKind.name, "list"),
	agentTool(DocsToolsKind.name, "read"),
	// Which places and things there are, a factory among them.
	agentTool(Workspace.name, "things"),
	agentTool(Workspace.name, "ask"),
	// Helpers, whose calls come through this hook as well. Single names: the kind's others change what agents may do.
	agentTool(SubagentToolsKind.name, "spawn"),
	agentTool(SubagentToolsKind.name, "send"),
	agentTool(SubagentToolsKind.name, "answer"),
	agentTool(SubagentToolsKind.name, "update"),
	agentTool(SubagentToolsKind.name, "stop"),
	agentTool(SubagentToolsKind.name, "list"),
	// A helper's own, by which it hands in an answer that has a form.
	"reply",
	...QUESTION_TOOLS,
]);

/** Kinds of which every tool is open. The to-do list is another plugin, which may not be there. */
const OPEN_KINDS: readonly string[] = [
	agentTool(FactoryKind.name, ""),
	agentTool(DocumentKind.name, ""),
	"souliane__todo__list__",
];

const TICKET = agentTool(FactoryKind.name, "create_ticket");

type Ask = (context: Context) => Promise<Standing>;

/** How long a call waits for the server's first word, how long once there is something to go by, and between two times. */
const WAIT_MS = 10_000;
const LATER_MS = 1000;
const AGAIN_MS = 250;

/** How a question ends where the server isn't there, or this worker closes. */
const AWAY: readonly string[] = ["unavailable", "released"];

const DONE = new Error("souliane.factory: the guard waits no longer");

/**
 * Closes a chat where it is known that it hands its work over. The server is asked once a turn; while it says nothing,
 * what it said last counts, which the session keeps also over a restart (`stored-standing.ts`). A session of which nobody
 * knows anything is left alone: a fault of ours must not stop other work. That is no lock against somebody who means harm.
 */
export class Guard {
	readonly #ask: Ask;
	readonly #waitMs: number;
	#last: Standing | undefined;
	/** Whether the server said so in this turn. */
	#isFresh = false;
	/** A call waited its whole time for a first word: the next one needn't. */
	#isSilent = false;
	#isReported = false;
	/** The question under way. It outlives the call it was asked for: its answer counts whenever it comes. */
	#question: Promise<void> | undefined;

	constructor(ask: Ask, waitMs = WAIT_MS) {
		this.#ask = ask;
		this.#waitMs = waitMs;
	}

	/** A turn begins: the server is asked anew. Its text waits a moment only. */
	async turn(wasAChat: () => Promise<boolean>, context: Context): Promise<Standing | undefined> {
		this.#isFresh = false;
		await this.#hears(LATER_MS, wasAChat, context);
		return this.#last;
	}

	/** What the session is to a call of the turn; `undefined`: nobody knows. */
	async #known(wasAChat: () => Promise<boolean>, context: Context): Promise<Standing | undefined> {
		await this.#hears(LATER_MS, wasAChat, context);
		// Nothing to go by: a server that only is slow gets its time, but not at every call.
		if (this.#last === undefined && !this.#isSilent) {
			await this.#hears(this.#waitMs - LATER_MS, wasAChat, context);
			this.#isSilent = this.#last === undefined;
		}
		return this.#last;
	}

	/** Waits so long for the server's word of this turn. `wasAChat`: what the session keeps, asked where it never spoke. */
	async #hears(ms: number, wasAChat: () => Promise<boolean>, context: Context): Promise<void> {
		if (this.#isFresh) return;
		// One that ended without an answer is asked again by the next call: a turn may last for hours.
		this.#question ??= this.#asked().finally(() => {
			this.#question = undefined;
		});
		const waiting = withCancel(context);
		await Promise.race([this.#question, sleep(ms, waiting.context)]).finally(() => waiting.cancel(DONE));
		if (this.#last === undefined && (await wasAChat())) this.#last ??= "chat";
	}

	/** Asks until the server answers, for as long as a first call waits. */
	async #asked(): Promise<void> {
		const asking = withCancel(BACKGROUND_CONTEXT);
		const end = sleep(this.#waitMs, asking.context).then(() => "late" as const);
		for (let said: Standing | "late" | undefined; said === undefined; ) {
			// The end first: a server that refuses at once would else win each time.
			said = await Promise.race([end, this.#ask(asking.context)]).catch((error) => this.#report(error));
			if (said === undefined) await sleep(AGAIN_MS, asking.context);
			else if (said !== "late") [this.#last, this.#isFresh, this.#isSilent] = [said, true, false];
		}
		asking.cancel(DONE);
	}

	/** A server that isn't there is what `#known` answers for. Any other fault opens chats, so somebody has to see it, once. */
	#report(error: unknown): undefined {
		if (this.#isReported || (isChordError(error) && AWAY.includes(error.code))) return;
		this.#isReported = true;
		reportError("souliane.factory: whether chats hand their work over could not be asked", error, BACKGROUND_CONTEXT);
	}

	hook() {
		return hook(ToolTask, {
			beforeTool: async ({ name }, api, context) => {
				if (isOpen(name)) return undefined;
				const standing = await this.#known(() => kept(api, context), context);
				return standing === "chat" ? { block: refusal(name, this.#isFresh) } : undefined;
			},
		});
	}
}

/** What can't be read is as if nothing was kept: a fault holds nobody up. */
async function kept(api: Pick<HookApi, "entries">, context: Context): Promise<boolean> {
	try {
		return await wasAChat(api, context);
	} catch (error) {
		context.abortSignal?.throwIfAborted();
		reportError("souliane.factory: what a session keeps about its project could not be read", error, context);
		return false;
	}
}

function refusal(name: string, isFresh: boolean): string {
	const why = `${name} is closed here: in this project the factory changes the code. `;
	return isFresh
		? `${why}Write it a ticket with ${TICKET}.`
		: `${why}The plugin Factory doesn't answer just now, so try once more in a minute. If it stays so, tell the person: ` +
				"they can turn Factory off on the Plugins page.";
}

function isOpen(name: string): boolean {
	return OPEN.has(name) || OPEN_KINDS.some((kind) => name.startsWith(kind));
}
