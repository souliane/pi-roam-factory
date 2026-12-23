// The git hooks of the sessions' folders. A push that must not happen is refused on the machine, before anything of it is
// on GitHub. The repository's own hooks still run: each of these calls the one of the same name.

import { SECRETS, wordsForGrep } from "./privacy.ts";

/** Set in the folder of a branch: the one its session may push. */
export const OWN_BRANCH = "factory.branch";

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

/**
 * For a session that only reads: a check or a review. The files of a review are the change itself, so no hook out of them
 * may run: an outsider could have written it.
 */
const NO_PUSH = `echo 'The factory refuses this push: this session only reads and pushes nothing.' >&2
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

function prePush({ defaultBranch, privateWords }: Rules): string {
	const words = wordsForGrep(privateWords);
	return `# It refuses what must never get onto GitHub.
default=${quoted(defaultBranch)}
secrets=${quoted(SECRETS)}
words=${quoted(words ?? "")}

export LC_ALL=C.UTF-8
refuse() {
	printf 'The factory refuses this push: %s\\n' "$1" >&2
	exit 1
}

own=$(git config --worktree --get ${OWN_BRANCH}) || refuse 'this folder has no branch of its own.'
[ "$2" = "$(git remote get-url --push origin)" ] || refuse 'it goes to another place than origin.'
texts=$(mktemp) && changes=$(mktemp) && pushed=$(mktemp) || refuse 'there is no room for a temporary file.'
trap 'rm -f "$texts" "$changes" "$pushed"' EXIT
cat > "$pushed"

while read -r _ commit to old; do
	[ "$to" = "refs/heads/$own" ] || refuse "this session may push only to its own branch $own, not to $to."
	[ "$own" != "$default" ] || refuse "$own is the default branch."
	case $commit in *[!0]*) ;; *) refuse "it would delete the branch $own." ;; esac
	case $old in *[!0]*)
		git merge-base --is-ancestor "$old" "$commit" 2> /dev/null ||
			refuse 'it would overwrite commits on GitHub. Fetch them and merge.' ;;
	esac

	# The messages, and every line that a commit adds, also one that a later commit takes out again.
	{
		printf '%s\\n' "$own" && git log --format=%B "$commit" --not --remotes=origin
	} > "$texts" &&
		git log -p --cc --text --no-renames --no-color --no-ext-diff --no-textconv --format= \\
			"$commit" --not --remotes=origin > "$changes" || refuse 'its commits could not be read.'
	grep -a '^[ +]*[+]' "$changes" >> "$texts"

	found=$(grep -aEo -m 1 -e "$secrets" "$texts" | head -n 1)
	[ -z "$found" ] ||
		refuse "it holds what looks like a secret, beginning with $(printf %.6s "$found"). Take it out of every commit."
	if [ -n "$words" ]; then
		found=$(grep -aEio -m 1 -e "$words" "$texts" | head -n 1)
		[ -z "$found" ] || refuse "it holds a word of the private list: “$found”. Take it out of every commit."
	fi
	if command -v gitleaks > /dev/null; then
		gitleaks stdin --no-banner --redact --exit-code 3 < "$texts" > /dev/null 2>&1
		[ $? -ne 3 ] || refuse 'gitleaks finds a secret in it. Run "gitleaks git" to see where.'
	fi
done < "$pushed" || exit 1

${find("pre-push")}"$theirs/pre-push" "$@" < "$pushed"
`;
}

/** As one word of a shell. */
function quoted(text: string): string {
	return `'${text.replaceAll("'", `'\\''`)}'`;
}
