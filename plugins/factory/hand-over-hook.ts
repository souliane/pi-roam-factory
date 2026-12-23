// What a chat in a factory's project may still call: what reads, and what hands work over. A list of what is open, like the
// fence of the factory's own sessions: a tool that a later Pi Roam or another plugin brings is closed until it stands here.

import {
	agentTool,
	BACKGROUND_CONTEXT,
	type Context,
	epochNow,
	isChordError,
	reportError,
	sleep,
	Workspace,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { DocsToolsKind } from "@earendil-works/pi-roam/v1/docs";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { type HookApi, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { ASK_TOOL, OPEN_TOOL, SETTLE_TOOL } from "../inbox/contract.ts";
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
	ASK_TOOL,
	OPEN_TOOL,
	SETTLE_TOOL,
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

/** What the session is, and whether the server said so just now; `undefined`: nobody knows. */
type Known = { readonly standing: Standing | undefined; readonly isFresh: boolean };

/**
 * Closes a chat where it is known that it hands its work over. The server's word counts, each time anew; while it says
 * nothing, what it said last does, which the session keeps also over a restart (`stored-standing.ts`). A session of which
 * nobody knows anything is left alone: a fault of ours must not stop other work. That is no lock against somebody who
 * means harm.
 */
export class Guard {
	readonly #ask: Ask;
	readonly #waitMs: number;
	#last: Standing | undefined;
	/** A call waited its whole time for a first word: the next one needn't. */
	#isSilent = false;
	#isReported = false;
	/** The question that is under way: whether it brought a word. */
	#question: Promise<boolean> | undefined;

	constructor(ask: Ask, waitMs = WAIT_MS) {
		this.#ask = ask;
		this.#waitMs = waitMs;
	}

	/** For a call. `wasAChat` tells what the session keeps; it is only asked while the server never spoke. */
	async known(wasAChat: () => Promise<boolean>, context: Context): Promise<Known> {
		const began = epochNow();
		let isFresh = await this.#hears(began + LATER_MS, context);
		if (this.#last === undefined && (await wasAChat())) this.#last ??= "chat";
		// Nothing to go by: a server that only is slow gets its time, but not at every call.
		if (this.#last === undefined && !this.#isSilent) {
			isFresh = await this.#hears(began + this.#waitMs, context);
			this.#isSilent = !isFresh;
		}
		return { standing: this.#last, isFresh };
	}

	/** For a text, which waits a moment only. That it got no word says nothing about the server. */
	async soon(wasAChat: () => Promise<boolean>, context: Context): Promise<Standing | undefined> {
		await this.#hears(epochNow() + LATER_MS, context);
		if (this.#last === undefined && (await wasAChat())) this.#last ??= "chat";
		return this.#last;
	}

	/**
	 * Waits for a word of the server until `end`; answers whether one came. Where the server isn't there, it asks again, but
	 * only while there is nothing to go by.
	 */
	async #hears(end: number, context: Context): Promise<boolean> {
		while (epochNow() < end) {
			if (await inTime(this.#asked(), end - epochNow(), context)) return true;
			if (this.#last !== undefined) return false;
			await sleep(Math.min(AGAIN_MS, Math.max(1, end - epochNow())), context);
		}
		return false;
	}

	/** Asks, unless a question is under way. It outlives the call it was asked for: its answer counts whenever it comes. */
	#asked(): Promise<boolean> {
		this.#question ??= this.#answered().finally(() => {
			this.#question = undefined;
		});
		return this.#question;
	}

	/** Whether the server answers one question, also one that never would. */
	async #answered(): Promise<boolean> {
		const asking = withCancel(BACKGROUND_CONTEXT);
		try {
			const late = sleep(this.#waitMs, asking.context).then(() => undefined);
			const said = await Promise.race([this.#ask(asking.context), late]);
			if (said === undefined) return false;
			this.#last = said;
			this.#isSilent = false;
			return true;
		} catch (error) {
			this.#report(error);
			return false;
		} finally {
			asking.cancel(new Error("souliane.factory: the guard asks no longer"));
		}
	}

	/** A server that isn't there is what `known` answers for. Any other fault opens chats, so somebody has to see it, once. */
	#report(error: unknown): void {
		if (this.#isReported || (isChordError(error) && AWAY.includes(error.code))) return;
		this.#isReported = true;
		reportError("souliane.factory: whether chats hand their work over could not be asked", error, BACKGROUND_CONTEXT);
	}

	hook() {
		return hook(ToolTask, {
			beforeTool: async ({ name }, api, context) => {
				if (isOpen(name)) return undefined;
				const { standing, isFresh } = await this.known(() => kept(api, context), context);
				return standing === "chat" ? { block: refusal(name, isFresh) } : undefined;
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

/** `answer`, or `false` when it takes longer than `ms`. */
async function inTime(answer: Promise<boolean>, ms: number, context: Context): Promise<boolean> {
	const waiting = withCancel(context);
	try {
		return await Promise.race([answer, sleep(Math.max(1, ms), waiting.context).then(() => false)]);
	} finally {
		waiting.cancel(new Error("souliane.factory: waits no longer"));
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
