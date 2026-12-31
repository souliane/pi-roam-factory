// Which processors a shell command of a session runs on: half of those that are free, at the lowest priority. What asks
// how many it may use, such as a test runner, then starts that many workers. No lock: a command may give itself all.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";

const MARK = "# on free processors: ";

// Reads the processors `taskset` says this shell may use, then `/proc/stat` twice. Free: busy less than half of the time
// between, low priority counted. By chance from the shell's number, so that commands which begin together differ.
const CHOOSE = [
	'/list:/ { for (i = split($NF, part, ","); i; i--) { m = split(part[i], r, /[-:]/);',
	'for (c = r[1]; c <= r[m > 1 ? 2 : 1]; c += m > 2 ? r[3] : 1) may["cpu" c] = 1 } };',
	"$1 in may { all = $2 + $3 + $4 + $5 + $6 + $7 + $8 + $9; total[$1] = all - total[$1];",
	"busy[$1] = all - $5 - $6 - busy[$1]; seen[$1]++ };",
	"END { srand(seed); for (c in seen) if (seen[c] == 2) {",
	"idle = busy[c] * 2 < total[c]; free += idle; key[c] = rand() + !idle; n++ };",
	"take = int((free + 1) / 2); if (take < 2) take = 2;",
	'for (; take && n; take--) { best = ""; for (c in key) if (best == "" || key[c] < key[best]) best = c;',
	'list = list comma substr(best, 4); comma = ","; delete key[best]; n-- };',
	"print list }",
].join(" ");

// POSIX sh on one line, without a here-document, which may make a file. `$$` is the command's own shell, so all it starts
// inherits. Every step may fail, as without `taskset` or `/proc/stat`: the command then runs all the same.
const LOOK = [
	`if [ -z "\${CPUS_SHARED+x}" ]; then`,
	"CPUS_SHARED=$({ LC_ALL=C taskset -pc $$ && cat /proc/stat && sleep 0.2 && cat /proc/stat; } 2>/dev/null |",
	`awk -v seed=$$ '${CHOOSE}' 2>/dev/null) || :;`,
	"export CPUS_SHARED;",
	'[ -z "$CPUS_SHARED" ] || taskset -pc "$CPUS_SHARED" $$ >/dev/null 2>&1 || :;',
	"renice -n 19 -p $$ >/dev/null 2>&1 || :; fi\n",
].join(" ");

/** `command` without what the hook put before it, for a gate: a call may go through the hooks again. */
export function bare(command: string): string {
	const at = command.indexOf(LOOK);
	return command.startsWith(MARK) && command.indexOf("\n") === at - 1 ? command.slice(at + LOOK.length) : command;
}

/** Stands last among a session's hooks, so that every gate and every change of a command before sees it bare. */
export const processorsHook = hook(ToolTask, {
	beforeTool: async ({ name, arguments: given }) => {
		const { command } = given;
		if (name !== "bash" || typeof command !== "string" || command.includes(LOOK)) return undefined;
		// The chat shows the first line of a script's running command: it names the command, past what a session exports.
		const head = /^(?!export |\s*$).{0,100}/m.exec(command)?.[0] ?? "";
		return { arguments: { ...given, command: `${MARK}${head}\n${LOOK}${command}` } };
	},
});
