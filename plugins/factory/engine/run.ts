// The one way the engine reaches anything outside: a function given to it that starts a program on the factory's machine.

/** One program to start. The small ones stand for the file system, since the machine may be another one than ours. */
export type Program = {
	readonly program:
		| "gh"
		| "git"
		| "gitleaks"
		| "cat"
		| "chmod"
		| "docker"
		| "dropdb"
		| "test"
		| "mkdir"
		| "mv"
		| "rm"
		| "realpath"
		| "install"
		| "find"
		| "kill"
		| "sleep"
		| "sh"
		| "head"
		| "tail";
	readonly args: readonly string[];
	readonly stdin?: string;
	readonly timeoutMs: number;
};

/** How it ended. `code` is the program's own, or one of the three below, as shells say it. */
export type Ran = { readonly code: number; readonly stdout: string; readonly stderr: string };

export const TOOK_TOO_LONG = 124;
export const SAID_TOO_MUCH = 125;
/** It isn't there, or its machine isn't: the reason is in `stderr`. */
export const NOT_STARTED = 127;

/** Starts a program, never through a shell of its own, and waits for its end. */
export type RunProgram = (program: Program) => Promise<Ran>;

/** What every program gets on top of its environment: nothing waits for a person, and git's words are always the same. */
export const QUIET = {
	GH_PROMPT_DISABLED: "1",
	GH_NO_UPDATE_NOTIFIER: "1",
	GIT_TERMINAL_PROMPT: "0",
	LC_ALL: "C.UTF-8",
} as const;
