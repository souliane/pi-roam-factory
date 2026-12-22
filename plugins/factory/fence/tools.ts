// Which tools a session of ours may call at all, wherever it runs. It is a list of what is open: a tool that a later Pi
// Roam or another plugin brings is closed until somebody opens it here. A hook sees every call, a script's nested ones and
// a subagent's too.
//
// A session that read a stranger's sentence and obeyed it could else put a plugin into Pi, and with it run anything on
// the server.

import { agentTool, Workspace } from "@earendil-works/pi-roam/v1";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { ASK_TOOL, OPEN_TOOL, SETTLE_TOOL } from "../../inbox/contract.ts";

/** What every session of ours may call. No subagents: they would go round the number of agents at once. */
const OPEN: readonly string[] = [
	"read",
	"write",
	"edit",
	"bash",
	"codemode",
	// What a compaction took out of its sight.
	agentTool(ContextToolsKind.name, "search"),
	agentTool(ContextToolsKind.name, "read"),
	// Its question to a person, what is still open of them, and closing one that was answered in the chat: else its card
	// stays, and the work waits for an answer that was given. The plugin Inbox refuses Pi's own way of asking.
	ASK_TOOL,
	OPEN_TOOL,
	SETTLE_TOOL,
	agentTool(Workspace.name, "ask"),
];

/** Refuses every tool but the open ones and `own`, those the session was given for its work. */
export function onlyTools(...own: readonly string[]) {
	return onlyThese(...OPEN, ...own);
}

/** Refuses every tool but `names`: for a session that may not even read a file or run a script. */
export function onlyThese(...names: readonly string[]) {
	const open = new Set(names);
	return hook(ToolTask, {
		beforeTool: async ({ name }) =>
			open.has(name)
				? undefined
				: { block: `${name} is closed to this session, whoever asks for it. Go on without it.` },
	});
}
