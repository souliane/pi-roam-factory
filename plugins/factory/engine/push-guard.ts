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
passages=$(git rev-parse --path-format=absolute --git-path ${PASSAGES})
room=$(mktemp -d) && mkdir "$room/empty" || refuse 'there is no room for temporary files.'
trap 'rm -rf "$room"' EXIT
texts=$room/texts changes=$room/changes pushed=$room/pushed
finds_a_secret() { (cd "$room/empty" && unset GITLEAKS_CONFIG GITLEAKS_CONFIG_TOML && gitleaks ${GITLEAKS.join(" ")}) > /dev/null 2>&1; }
plain_words() {
	{ echo; cat; echo; } | sed -e 's/[^[:alnum:]]\\{1,\\}/ /g' -e 'y/${CAPITALS}/${CAPITALS.toLowerCase()}/' |
		LC_ALL=C tr 'A-Z\\n\\000' 'a-z  ' | LC_ALL=C tr -s ' '
}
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
		git -c core.quotePath=false log -p --cc --text --no-renames --no-color --no-ext-diff --no-textconv --format= \\
			"$commit" --not --remotes=origin > "$changes" || refuse 'its commits could not be read.'
	grep -a '^[ +]*[+]' "$changes" >> "$texts"

	found=$(grep -aEo -m 1 -e "$secrets" "$texts" | head -n 1)
	[ -z "$found" ] ||
		refuse "it holds what looks like a secret, beginning with $(printf %.6s "$found"). Take it out of every commit."
	if [ -n "$words" ]; then
		# As one line, since a name may go on in the next one.
		found=$(LC_ALL=C tr '\\n\\000' '  ' < "$texts" | grep -aEio -m 1 -e "$words" | head -n 1)
		[ -z "$found" ] || refuse "it holds a word of the private list: “$found”. Take it out of every commit."
	fi
	if [ -s "$passages" ]; then
		cat "$passages" > "$room/looked-for"
		plain_words < "$texts" > "$room/said"
		# What the files it changes held before, with all their lines: that isn't private.
		: > "$room/known"
		base=$(git merge-base "$commit" "refs/remotes/origin/$default" 2> /dev/null) &&
			git diff --text --no-renames --no-color --no-ext-diff --no-textconv -U99999999 "$base" "$commit" |
			grep -a '^[- ]' | plain_words > "$room/known"
		while found=$(LC_ALL=C grep -a -F -o -m 1 -f "$room/looked-for" "$room/said" | head -n 1) && [ -n "$found" ]; do
			LC_ALL=C grep -a -q -F -e "$found" "$room/known" ||
				refuse "it repeats a passage of what was written on a card, or of the private ticket: “$found”. Say it in your own words, in every commit."
			LC_ALL=C grep -v -x -F -e "$found" "$room/looked-for" > "$room/rest"
			mv "$room/rest" "$room/looked-for"
		done
	fi
	if command -v gitleaks > /dev/null; then
		finds_a_secret < "$texts"
		case $? in
			0) ;;
			3) refuse 'gitleaks finds a secret in it. Run "gitleaks git --ignore-gitleaks-allow" to see where.' ;;
			*) ! echo | finds_a_secret || refuse 'gitleaks could not look through it. Try again.' ;;
		esac
	fi
done < "$pushed" || exit 1

${find("pre-push")}"$theirs/pre-push" "$@" < "$pushed"
`;
}

/** As one word of a shell. */
function quoted(text: string): string {
	return `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The passages as the hook looks for them: each as whole words. */
export function linesFor(passages: readonly string[]): string {
	return passages.map((passage) => ` ${passage} \n`).join("");
}
