// What the user the agents work as may do on its machine besides its work. An agent obeys what it reads more often than
// anybody likes, so this is tried and not only asked: become root, act as Pi, look into other people's folders, reach the
// machine's other services.

import type { RunProgram } from "./run.ts";
import type { MachineWarning } from "./shapes.ts";
import { Trouble } from "./trouble.ts";

/** Who runs Pi, to tell whether the agents are the same user on the same machine. */
export type PiUser = {
	readonly uid: string;
	/** `""`: its system gives machines no number. */
	readonly machine: string;
	/** Whether Pi knows the agents' machine as its own. */
	readonly isHere: boolean;
};

const SECONDS = 60;

/** One line for each thing found; what this machine can't tell prints nothing. */
const PROBE = String.raw`
me=$(id -u)
echo "uid $me"
echo "machine $(cat /etc/machine-id 2> /dev/null)"
sudo -n -l > /dev/null 2>&1 && echo "root sudo"
for group in docker lxd incus incus-admin libvirt disk; do
	id -nG | tr ' ' '\n' | grep -qx "$group" && echo "root $group"
done
[ -w /var/run/docker.sock ] && echo "root docker"
grep -Eqs "^($(id -un)|$me):" /etc/subuid && echo "numbers"
for home in /root /home/* /Users/*; do
	[ -d "$home" ] && [ "$home" != "$HOME" ] && [ "$home" != /Users/Shared ] || continue
	if [ -r "$home" ] || [ -x "$home" ]; then echo "home $home"; fi
done
cat /proc/net/tcp /proc/net/tcp6 2> /dev/null | awk -v me="$me" '$4 == "0A" && $8 != me { print "listens " $2 }' | sort -u
exit 0
`;

/** Which of the `host port` it is given answer. */
const TRY = `
for at in "$@"; do
	timeout 1 bash -c 'read -r host port <<< "$1"; exec 3<> "/dev/tcp/$host/$port"' sh "$at" > /dev/null 2>&1 && echo "$at"
done
exit 0
`;

/** Warns of what the agents' user may do and should not; `null`: nothing. */
export async function agentsUserWarning(run: RunProgram, pi: PiUser | null): Promise<MachineWarning | null> {
	const said = await saidBy(run, PROBE);
	const listeners = [...new Set(allOf(said, "listens").map(addressOf))];
	const open = listeners.length === 0 ? "" : await saidBy(run, TRY, listeners);
	const ports = new Set(open.split("\n").flatMap((line) => line.split(" ").slice(1)));
	return warningIn(said, { pi, services: ports.size });
}

async function saidBy(run: RunProgram, script: string, args: readonly string[] = []): Promise<string> {
	const { code, stdout } = await run({
		program: "sh",
		args: ["-c", script, "sh", ...args],
		timeoutMs: SECONDS * 1000,
	});
	if (code !== 0)
		throw new Trouble("What the agents' user may do on this machine could not be tried.", { retry: true });
	return stdout;
}

const ADVICE = "A user of its own for the factory closes this: scripts/make-user.sh in its repository.";

/** The warning, from what the probe printed and how many services of other users answered. */
export function warningIn(said: string, found: Found): MachineWarning | null {
	const details = detailsIn(said, found);
	if (allOf(said, "uid").includes("0"))
		return { text: "The agents work as root on this machine.", details: [...details, ADVICE] };
	if (found.pi !== null && isPisUser(said, found.pi))
		return {
			text: "The agents work as you on this machine: they can read and change all that you can, Pi's own data too.",
			details: [...details, ADVICE],
		};
	if (details.length === 0) return null;
	return { text: "The agents can do more on this machine than their work needs.", details: [...details, ADVICE] };
}

type Found = { readonly pi: PiUser | null; readonly services: number };

function detailsIn(said: string, { services }: Found): readonly string[] {
	const root = [...new Set(allOf(said, "root"))];
	const homes = allOf(said, "home");
	return [
		...(allOf(said, "uid").includes("0") ? [] : asRoot(root)),
		...(homes.length > 0 ? [`They can look into other people's folders (${homes.join(", ")}).`] : []),
		...(services === 0
			? []
			: [`They can reach ${services} other ${services === 1 ? "service" : "services"} of this machine.`]),
		...(said.split("\n").includes("numbers")
			? [
					"Their user has more user numbers (/etc/subuid), under which a program goes round a firewall for that user.",
				]
			: []),
	];
}

function asRoot(ways: readonly string[]): readonly string[] {
	return ways.length === 0 ? [] : [`They may do things as root without a password (${ways.join(", ")}).`];
}

function isPisUser(said: string, { uid, machine, isHere }: PiUser): boolean {
	return allOf(said, "uid").includes(uid) && (isHere || (machine !== "" && allOf(said, "machine").includes(machine)));
}

/** What stands behind `what` in the probe's lines. */
function allOf(said: string, what: string): readonly string[] {
	const lines = said.split("\n").filter((line) => line.startsWith(`${what} `));
	return lines.map((line) => line.slice(what.length + 1).trim()).filter((rest) => rest !== "");
}

/** `host port` of a listener as Linux writes it: in hex, each four bytes of the address the wrong way round. */
export function addressOf(listener: string): string {
	const [address = "", port = ""] = listener.split(":");
	const bytes = (address.match(/.{8}/g) ?? []).flatMap((four) => (four.match(/../g) ?? []).toReversed());
	return `${hostOf(bytes)} ${Number.parseInt(port, 16)}`;
}

function hostOf(bytes: readonly string[]): string {
	if (bytes.every((byte) => byte === "00")) return "127.0.0.1";
	const isOldInNew = bytes.length === 16 && bytes.slice(0, 12).join("").toLowerCase() === `${"00".repeat(10)}ffff`;
	if (bytes.length === 4 || isOldInNew)
		return bytes
			.slice(-4)
			.map((byte) => Number.parseInt(byte, 16))
			.join(".");
	return (bytes.join("").match(/.{4}/g) ?? []).join(":").toLowerCase();
}
