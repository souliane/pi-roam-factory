// What this machine knows of its owner without being told: their private repositories, its own names and addresses, and what
// they called things in Pi. None of it may get into a public repository. A name that is a plain word can't be refused, since
// it may just be that word: whoever reads the change before it goes out is told of it instead.

import { gunzip } from "node:zlib";
import { readWritableRepositories } from "./github.ts";
import type { RunProgram } from "./run.ts";
import type { Repository } from "./things.ts";
import { Trouble } from "./trouble.ts";

export type KnownHere = {
	/** Whatever holds one of these doesn't go out. */
	readonly refused: readonly string[];
	/** Plain words: a reader looks what they mean where they stand. */
	readonly told: readonly string[];
};

/** Each answer on a line of its own, after what it is. `$1`: the folder with the clones. The last line says that it got there. */
const ASK = `for each in "$HOME" /home/* /Users/*; do [ -d "$each" ] && echo "home $each"; done
echo "user $(id -un)"
echo "host $(uname -n)"
for each in $(hostname -I 2> /dev/null); do echo "address $each"; done
echo "email $(git config --global user.email)"
sed -n 's/^search[[:space:]]\\{1,\\}//p' /etc/resolv.conf 2> /dev/null | tr -s ' \\t' '\\n\\n' | sed 's/^/host /'
sed -n 's/^[[:space:]]*[Hh]ost\\([Nn]ame\\)\\{0,1\\}[[:space:]]\\{1,\\}//p' "$HOME/.ssh/config" 2> /dev/null |
	tr -s ' \\t' '\\n\\n' | sed 's/^/host /'
for each in "$1"/*/.git; do
	[ -e "$each" ] && git -C "\${each%/.git}" remote get-url origin 2> /dev/null | sed 's/^/clone /'
done
echo "end here"`;

/** Shorter ones stand in half of all words. */
const SHORTEST = 4;

/**
 * `repository`: the public one all this is kept out of, `folder`: its clone, `names`: what its owner called things in Pi. Throws
 * when it couldn't look: silence would say that there is nothing.
 */
export async function knownHere(
	run: RunProgram,
	repository: Pick<Repository, "name" | "defaultBranch">,
	folder: string,
	names: readonly string[],
): Promise<KnownHere> {
	const all = await readWritableRepositories(run);
	const open = all.filter((each) => each.public).map((each) => each.repository);
	const isOpen = new Set([repository.name, ...open].flatMap((whole) => [whole, ...whole.split("/")]).map(small));
	const said = await askTheMachine(run, folder.slice(0, folder.lastIndexOf("/")));
	const closed = [
		...all.filter((each) => !each.public).map((each) => each.repository),
		...said.flatMap(({ what, value }) =>
			what === "clone" ? (/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(value)?.[1] ?? []) : [],
		),
		...names.filter((name) => /^[\w.-]+\/[\w.-]+$/.test(name)),
	].filter((name) => !isOpen.has(small(name)));

	const known = [
		...closed.map((value) => ({ value, isClear: true })),
		...[...closed.flatMap((name) => name.split("/")), ...names].map((value) => ({
			value,
			isClear: isDistinct(value),
		})),
		...said.flatMap(({ what, value }) => {
			const isClear = IS_CLEAR[what]?.(value);
			return isClear === undefined ? [] : [{ value, isClear }];
		}),
	].filter(({ value }) => value.length >= SHORTEST && !isOpen.has(small(value)) && !OF_EVERYBODY.test(value));
	const clear = once(known.filter(({ isClear }) => isClear).map(({ value }) => value));
	const isPublic = await inPublic(run, folder, repository.defaultBranch, clear);
	const refused = clear.filter((name) => !isPublic.has(small(name)));
	const isRefused = new Set(refused.map(small));
	return { refused, told: once(known.map(({ value }) => value)).filter((name) => !isRefused.has(small(name))) };
}

type SaidHere = { readonly what: string; readonly value: string };

async function askTheMachine(run: RunProgram, clones: string): Promise<readonly SaidHere[]> {
	const { stdout, stderr } = await run({ program: "sh", args: ["-c", ASK, "sh", clones], timeoutMs: 40_000 });
	const said = stdout.split("\n").flatMap((line) => {
		const [, what, value] = /^(\w+) (\S.*)$/.exec(line) ?? [];
		return what === undefined || value === undefined ? [] : [{ what, value: value.trim() }];
	});
	if (said.at(-1)?.what === "end") return said;
	throw new Trouble(
		`It isn't known what of this machine is private, so nothing gets public: ${stderr.trim().slice(-200)}`,
		{
			retry: true,
		},
	);
}

/**
 * Says each word of the default branch once that has more in it than letters: how many bytes that is, and then the words, packed.
 * `$1`: the clone, `$2`: the branch. grep ends with 1 when it finds none, which is no failure.
 */
const PUBLIC_WORDS = `words=$(mktemp) || exit 2
trap 'rm -f "$words"' EXIT
LC_ALL=C.UTF-8 git -C "$1" grep -I -h -o -E '[^[:space:]]*[^[:alpha:][:space:]][^[:space:]]*' "$2" -- > "$words"
[ $? -le 1 ] || exit 2
LC_ALL=C sort -u -o "$words" "$words" && wc -c < "$words" && gzip -c "$words" | base64`;

/**
 * Those of `names` that stand in the public default branch already, in small letters: to refuse them keeps nothing private.
 * The names never go to the machine. One of several words is taken for private, since only single words come from there.
 */
async function inPublic(
	run: RunProgram,
	folder: string,
	defaultBranch: string,
	names: readonly string[],
): Promise<ReadonlySet<string>> {
	if (names.length === 0) return new Set();
	const args = ["-c", PUBLIC_WORDS, "sh", folder, `refs/remotes/origin/${defaultBranch}`];
	const { code, stdout, stderr } = await run({ program: "sh", args, timeoutMs: 60_000 });
	const [length = "", packed = ""] = stdout.split(/\n(.*)/s);
	const words = code === 0 ? await unpacked(Buffer.from(packed, "base64")) : undefined;
	if (words === undefined || words.length !== Number(length))
		throw new Trouble(`The public words of ${folder} could not be read: ${stderr.trim().slice(-200)}`, {
			retry: true,
		});
	const text = words.toString("utf8").toLowerCase();
	return new Set(names.map(small).filter((name) => standsAlone(name, text)));
}

/** `undefined`: it isn't whole. */
async function unpacked(packed: Buffer): Promise<Buffer | undefined> {
	return new Promise((done) => {
		gunzip(packed, (error, words) => done(error === null ? words : undefined));
	});
}

/** Whether `name` stands somewhere in `text` and is no part of a longer word there. */
function standsAlone(name: string, text: string): boolean {
	for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
		const end = at + name.length;
		const goesOn =
			/[\p{L}\p{N}_]$/u.test(text.slice(Math.max(0, at - 2), at)) ||
			/^[\p{L}\p{N}_]/u.test(text.slice(end, end + 2));
		if (!goesOn) return true;
	}
	return false;
}

/** Whether what the machine says can mean nothing else. */
const IS_CLEAR: Readonly<Record<string, (value: string) => boolean | undefined>> = {
	home: () => true,
	user: () => false,
	host: (name) => (/[*?!]/.test(name) ? undefined : isDistinct(name)),
	address: (address) => !isEverywhere(address),
	email: (address) => (address.endsWith("noreply.github.com") ? undefined : true),
};

const OF_EVERYBODY =
	/^(?:localhost|localdomain|local|github\.com|gitlab\.com|bitbucket\.org|\/root|127\.0\.0\.1|::1)$/i;

/** Words of letters alone may be meant as such. */
function isDistinct(name: string): boolean {
	return !/^[\p{L}\s]+$/u.test(name);
}

/** The addresses that every home and every Docker has. */
function isEverywhere(address: string): boolean {
	return /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|fe80:|f[cd])/i.test(address);
}

function small(name: string): string {
	return name.toLowerCase();
}

function once(names: readonly string[]): readonly string[] {
	return [...new Map(names.map((name) => [small(name), name])).values()];
}
