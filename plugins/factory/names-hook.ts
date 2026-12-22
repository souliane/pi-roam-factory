// The names a session starts everything under: two agents side by side would else use one port, one database, one
// container name, and nobody could tell afterwards what to end. Every shell of the session gets them in its environment,
// a terminal's too, whether or not the agent thinks of it.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";

/** The shell tool, the same name in a script's nested calls. */
const BASH = "bash";

/** Pi Roam's tool that opens a terminal and types `command` into its shell. What is typed there later has the names, too. */
const TERMINAL = "pi__terminals__tools__open";

/** The hook that puts `names()` before every shell command, and into every new terminal. */
export function namesHook(names: () => Readonly<Record<string, string>>) {
	return hook(ToolTask, {
		beforeTool: async ({ name, arguments: given }) => {
			const isTerminal = name === TERMINAL;
			// A terminal may be opened without a command, to type into it later.
			const command = given.command ?? (isTerminal ? "" : undefined);
			if ((name !== BASH && !isTerminal) || typeof command !== "string") return undefined;
			const lines = exportsOf(names());
			// Asked again on every wake of the call: put there once.
			if (lines === "" || command.startsWith(lines)) return undefined;
			return { arguments: { ...given, command: `${lines}${command}` } };
		},
	});
}

/** The shell line that sets `names`; empty for none. A name that is none for a shell is left out. */
function exportsOf(names: Readonly<Record<string, string>>): string {
	const set = Object.entries(names).filter(([name]) => /^[A-Z_][A-Z0-9_]*$/.test(name));
	if (set.length === 0) return "";
	return `export ${set.map(([name, value]) => `${name}='${value.replaceAll("'", "'\\''")}'`).join(" ")}\n`;
}
