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
	withAbortSignal,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { DocsToolsKind } from "@earendil-works/pi-roam/v1/docs";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SubagentToolsKind } from "@earendil-works/pi-roam/v1/subagents";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { QUESTION_TOOLS } from "../inbox/contract.ts";
import type { Standing } from "./chat-rule.ts";
import { FactoryKind } from "./contract.ts";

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

/** How long a session's first call waits for the server's first word, and how long a question goes on for. */
const WAIT_MS = 5000;
/** How long any other call waits, and the pause between two times it is asked. */
const SHORT_MS = 250;

/** How a question ends where the server isn't there, or this worker closes. */
const AWAY: readonly string[] = ["unavailable", "released"];

const DONE = new Error("souliane.factory: the guard waits no longer");

/**
 * Closes a chat that hands its work over. The server says at each call whether it is one; while it says nothing, what it
 * said last counts. The first call of a session waits longer: with Pi starting anew, a chat may be ahead of the server. A
 * session of which nobody knows anything is left alone: a fault of ours must not stop other work. That is no lock against
 * somebody who means harm.
 */
export class Guard {
	readonly #ask: Ask;
	#last: Standing | undefined;
	/** A call waited its whole time for a first word: the next one needn't. */
	#isSilent = false;
	#isReported = false;
	/** The question under way. It outlives the call it was asked for: its answer counts whenever it comes. */
	#question: Promise<void> | undefined;

	constructor(ask: Ask) {
		this.#ask = ask;
	}

	/** What the session is; `undefined`: nobody knows. */
	async standing(context: Context): Promise<Standing | undefined> {
		const isFirst = this.#last === undefined && !this.#isSilent;
		this.#question ??= this.#asked().finally(() => {
			this.#question = undefined;
		});
		const waiting = withCancel(context);
		const end = sleep(isFirst ? WAIT_MS : SHORT_MS, waiting.context);
		await Promise.race([this.#question, end]).finally(() => waiting.cancel(DONE));
		this.#isSilent = this.#last === undefined;
		return this.#last;
	}

	/** Asks until the server answers, for as long as a first call waits. */
	async #asked(): Promise<void> {
		const limit = AbortSignal.timeout(WAIT_MS);
		while (!limit.aborted) {
			try {
				this.#last = await this.#ask(withAbortSignal(limit, BACKGROUND_CONTEXT));
				return;
			} catch (error) {
				if (!limit.aborted) this.#report(error);
				await sleep(SHORT_MS, BACKGROUND_CONTEXT);
			}
		}
	}

	/** A server that isn't there is what `standing` answers for. Any other fault opens chats: somebody has to see it, once. */
	#report(error: unknown): void {
		if (this.#isReported || (isChordError(error) && AWAY.includes(error.code))) return;
		this.#isReported = true;
		reportError("souliane.factory: whether chats hand their work over could not be asked", error, BACKGROUND_CONTEXT);
	}

	hook() {
		return hook(ToolTask, {
			beforeTool: async ({ name }, _api, context) =>
				isOpen(name) || (await this.standing(context)) !== "chat" ? undefined : { block: refusal(name) },
		});
	}
}

function refusal(name: string): string {
	return (
		`${name} is closed here: in this project the factory changes the code. Write it a ticket with ${TICKET}. If the ` +
		"plugin Factory doesn't answer, tell the person: they can turn it off on the Plugins page."
	);
}

function isOpen(name: string): boolean {
	return OPEN.has(name) || OPEN_KINDS.some((kind) => name.startsWith(kind));
}
