// The names a session starts everything under: two agents side by side would else use one port, one database, one
// container name, and nobody could tell afterwards what to end. Every shell of the session gets them in its environment,
// whether or not the agent thinks of it.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";

/** The shell tool, the same name in a script's nested calls. */
const BASH = "bash";

/** The hook that puts `names()` before every shell command. */
export function namesHook(names: () => Readonly<Record<string, string>>) {
	return hook(ToolTask, {
		beforeTool: async ({ name, arguments: given }) => {
			const { command } = given;
			if (name !== BASH || typeof command !== "string") return undefined;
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
