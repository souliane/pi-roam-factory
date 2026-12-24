// The git hooks of the sessions' folders. A push that must not happen is refused on the machine, before anything of it is
// on GitHub. The repository's own hooks still run: each of these calls the one of the same name.

import { GITLEAKS, SECRETS, wordsForGrep } from "./privacy.ts";

/** Set in the folder of a branch: the one its session may push. */
export const OWN_BRANCH = "factory.branch";

/** Those that `tr` can't make small. */
const CAPITALS = "ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝ";

/** In the folder's own git folder: the passages that are private, one on each line. */
export const PASSAGES = "factory-passages";

/** The hooks a repository may bring along. */
const OTHERS = [
	"applypatch-msg",
	"commit-msg",
	"post-checkout",
	"post-commit",
	"post-merge",
	"post-rewrite",
	"pre-applypatch",
	"pre-commit",
	"pre-merge-commit",
	"pre-rebase",
	"prepare-commit-msg",
];

export type Rules = {
	readonly defaultBranch: string;
	/** Words that may not be pushed. Empty where the repository isn't public. */
	readonly privateWords: readonly string[];
};

/** Every hook file by its name, below the folder of the hooks. */
export function hookFiles(rules: Rules): ReadonlyMap<string, string> {
	const others = OTHERS.map((name) => [`work/${name}`, `${HEAD}${theirs(name)}`] as const);
	return new Map([["work/pre-push", `${HEAD}${prePush(rules)}`], ...others, ["review/pre-push", `${HEAD}${NO_PUSH}`]]);
}

const HEAD = `#!/bin/sh
# The factory writes this file for the folders of its sessions.
`;

/** The files of a review are the change itself, so no hook out of them may run: an outsider could have written it. */
const NO_PUSH = `echo 'The factory refuses this push: the session of a review pushes nothing.' >&2
exit 1
`;

/** Finds the repository's own hook, wherever it keeps them, or ends. The factory's own folder is no such place: it would call itself. */
function find(name: string): string {
	return `theirs=$(git config --type=path --local --get core.hooksPath) ||
	theirs=$(git rev-parse --path-format=absolute --git-common-dir)/hooks
[ -x "$theirs/${name}" ] || exit 0
[ ! "$theirs/${name}" -ef "$0" ] || exit 0
`;
}

function theirs(name: string): string {
	return `${find(name)}exec "$theirs/${name}" "$@"
`;
}

function prePush(rules: Rules): string {
	return `# It refuses what must never get onto GitHub.
refuse() {
	printf 'The factory refuses this push: %s\\n' "$1" >&2
	exit 1
}
fail() { refuse "$1"; }
default=${quoted(rules.defaultBranch)}
own=$(git config --worktree --get ${OWN_BRANCH}) || refuse 'this folder has no branch of its own.'
[ "$2" = "$(git remote get-url --push origin)" ] || refuse 'it goes to another place than origin.'
passages=$(git rev-parse --path-format=absolute --git-path ${PASSAGES})
there=--remotes=origin base=refs/remotes/origin/$default everywhere=' of every commit'
${beginning(rules.privateWords)}
pushed=$room/pushed
cat > "$pushed"

while read -r _ commit to old; do
	[ "$to" = "refs/heads/$own" ] || refuse "this session may push only to its own branch $own, not to $to."
	[ "$own" != "$default" ] || refuse "$own is the default branch."
	case $commit in *[!0]*) ;; *) refuse "it would delete the branch $own." ;; esac
	case $old in *[!0]*)
		git merge-base --is-ancestor "$old" "$commit" 2> /dev/null ||
			refuse 'it would overwrite commits on GitHub. Fetch them and merge.' ;;
	esac
${SEARCH}
done < "$pushed" || exit 1

${find("pre-push")}"$theirs/pre-push" "$@" < "$pushed"
`;
}

/** How `lookScript` ends when it found something; what it found is all it says. */
export const FOUND = 3;

/**
 * The same search, for the engine: a program for `sh -s <repository> <commit> <branch> <base> [before]`. It looks through what
 * `commit` would bring to GitHub as `branch`, where GitHub has the commits `base` and `before`. No name of a branch says
 * what GitHub has: a session can write those. `passages`: those that are private.
 */
export function lookScript(words: readonly string[], passages: readonly string[]): string {
	// One function, so that nothing in it reads the rest of the script as its own input.
	return `look() {
refuse() {
	printf '%s' "$1"
	exit ${FOUND}
}
fail() {
	printf '%s' "$1" >&2
	exit 1
}
cd "$1" || exit 1
commit=$2 own=$3 base=$4 there="$4 $5" everywhere=
${beginning(words)}
passages=$room/passages
printf '%s' ${quoted(linesFor(passages))} > "$passages" || fail 'there is no room for temporary files.'
${SEARCH}
}
look "$@" < /dev/null
`;
}

/** What both begin with. */
function beginning(words: readonly string[]): string {
	return `secrets=${quoted(SECRETS)}

export LC_ALL=C.UTF-8 GIT_NO_REPLACE_OBJECTS=1
room=$(mktemp -d) && mkdir "$room/empty" || fail 'there is no room for temporary files.'
trap 'rm -rf "$room"' EXIT
all=$room/all texts=$room/texts changes=$room/changes line=$room/line
printf '%s' ${quoted(
		wordsForGrep(words)
			.map((each) => `${each}\n`)
			.join(""),
	)} > "$room/words" || fail 'there is no room for temporary files.'
finds_a_secret() { (cd "$room/empty" && unset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML && gitleaks ${GITLEAKS.join(" ")}) > /dev/null 2>&1; }
plain_words() {
	{ echo; cat; echo; } | sed -e 's/[^[:alnum:]]\\{1,\\}/ /g' -e 'y/${CAPITALS}/${CAPITALS.toLowerCase()}/' |
		LC_ALL=C tr 'A-Z\\n\\000' 'a-z  ' | LC_ALL=C tr -s ' '
}
# grep ends with 0 or 1 when it has looked. Anything else is no “nothing found”.
looked() { [ "$1" -le 1 ] || fail 'grep could not look through it.'; }
# Says a file, and once more what is written in it otherwise than in UTF-8: UTF-16, by its NULs, and Latin-1.
readable() {
	LC_ALL=C tr -d '\\000' < "$1" > "$room/bare" && cat "$1" || fail 'there is no room for temporary files.'
	[ "$(wc -c < "$1")" = "$(wc -c < "$room/bare")" ] || cat "$room/bare"
	grep -a -v -x '.*' "$room/bare" > "$room/old"
	looked $?
	[ ! -s "$room/old" ] || iconv -f ISO-8859-1 -t UTF-8 "$room/old" || fail 'a file in it is not in UTF-8, and iconv could not read it.'
}
# Leaves the first match in “found”: first <locale> <how grep looks, and where>
first() {
	locale=$1
	shift
	found=$(LC_ALL=$locale grep -a -o -m 1 "$@")
	looked $?
	found=$(printf '%s\\n' "$found" | head -n 1)
}`;
}

/** Zero width, soft hyphens, direction marks, tags and the like: a name with one of them inside reads as without it. */
const UNSEEN = [
	[0xad, 0xad],
	[0x3_4f, 0x3_4f],
	[0x6_1c, 0x6_1c],
	[0x11_5f, 0x11_60],
	[0x18_0b, 0x18_0f],
	[0x20_0b, 0x20_0f],
	[0x20_2a, 0x20_2e],
	[0x20_60, 0x20_6f],
	[0x31_64, 0x31_64],
	[0xfe_00, 0xfe_0f],
	[0xfe_ff, 0xfe_ff],
	[0xff_a0, 0xff_a0],
	[0xe_00_01, 0xe_00_7f],
]
	.flatMap(([from = 0, to = 0]) => Array.from({ length: to - from + 1 }, (_, at) => String.fromCodePoint(from + at)))
	.join("|");

/**
 * Looks through what `$commit` brings to the branch `$own` beyond `$there`: `refuse` says what it found, `fail` that it
 * couldn't look.
 */
const SEARCH = `
	# The messages, the names, and every line that a commit adds, also one that a later commit takes out again.
	# “there” is one word or two.
	{
		printf '%s\\n' "$own" && git log --format=%B "$commit" --not $there &&
			git -c core.quotePath=false log --name-only -c --no-renames --diff-filter=d --format= \\
				"$commit" --not $there
	} > "$all" &&
		git -c core.quotePath=false log -p --cc --text --no-renames --no-color --no-ext-diff --no-textconv --format= \\
			"$commit" --not $there > "$changes" || fail 'its commits could not be read.'
	grep -a '^[ +]*[+]' "$changes" >> "$all"
	looked $?
	readable "$all" > "$room/read"
	LC_ALL=C sed -E 's/${UNSEEN}//g' "$room/read" > "$texts" || fail 'there is no room for temporary files.'

	first C.UTF-8 -E -e "$secrets" "$texts"
	[ -z "$found" ] ||
		refuse "it holds what looks like a secret, beginning with $(printf %.6s "$found"). Take it out$everywhere."
	# As one line, since a name may go on in the next one.
	LC_ALL=C tr '\\n\\000' '  ' < "$texts" > "$line" || fail 'there is no room for temporary files.'
	while IFS= read -r each; do
		printf '%s\\n' "$each" > "$room/each" || fail 'there is no room for temporary files.'
		first C.UTF-8 -E -i -f "$room/each" "$line"
		[ -z "$found" ] || refuse "it holds a word of the private list: “$found”. Take it out$everywhere."
	done < "$room/words"
	if [ -s "$passages" ]; then
		cat "$passages" > "$room/looked-for" && plain_words < "$texts" > "$room/said" && [ -s "$room/said" ] ||
			fail 'there is no room for temporary files.'
		# What the files it changes held before, with all their lines: that isn't private.
		: > "$room/known"
		common=$(git merge-base "$commit" "$base" 2> /dev/null) &&
			git diff --text --no-renames --no-color --no-ext-diff --no-textconv -U99999999 "$common" "$commit" |
			grep -a '^[- ]' > "$room/before" && readable "$room/before" > "$room/read" &&
			plain_words < "$room/read" > "$room/known"
		while first C -F -f "$room/looked-for" "$room/said" && [ -n "$found" ]; do
			LC_ALL=C grep -a -q -F -e "$found" "$room/known" ||
				refuse "it repeats a passage of what was written on a card, or of the private ticket: “$found”. Take it out$everywhere, and say it in your own words."
			LC_ALL=C grep -v -x -F -e "$found" "$room/looked-for" > "$room/rest"
			looked $?
			mv "$room/rest" "$room/looked-for"
		done
	fi
	if command -v gitleaks > /dev/null; then
		finds_a_secret < "$texts"
		case $? in
			0) ;;
			3) refuse 'gitleaks finds a secret in it. Run "gitleaks git --ignore-gitleaks-allow" to see where.' ;;
			*) ! echo | finds_a_secret || fail 'gitleaks could not look through it. Try again.' ;;
		esac
	fi`;

/** As one word of a shell. */
function quoted(text: string): string {
	return `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The passages as the hook looks for them: each as whole words. */
export function linesFor(passages: readonly string[]): string {
	return passages.map((passage) => ` ${passage} \n`).join("");
}
