// Finds in a change what makes its own checks weaker, and what it brings of other people's packages, line by line and
// without an agent. None of it has to be wrong, but a review must give a reason for each before it passes.

export type ChangedFile = {
	readonly name: string;
	readonly status: string;
	readonly previousName: string | null;
	/** How many lines changed; 0 for what is no text. */
	readonly changes: number;
	/** `null`: GitHub leaves out what is too big, and what is no text. */
	readonly patch: string | null;
	/** Git says so of the commit; GitHub's list doesn't. What it leads to is its text. */
	readonly isLink?: true;
};

const MOST = 40;

const TEST_FILE =
	/(^|\/)(tests?|__tests__|specs?|e2e)\/|(^|\/)test_[^/]+\.py$|[._-](test|spec)\.[a-z]+$|_test\.(go|py|rb)$|Tests?\.(java|kt|cs)$/;
const TEST_CASE =
	/^\s*(async\s+)?def test_|^\s*(it|test|describe)(\.each)?\s*[(.`]|^\s*@Test\b|^\s*func Test|^\s*#\[test\]/;
const SKIPPED =
	/\b(it|test|describe|suite)\.(skip|skipIf|runIf|only|todo|fixme|fails|failing)\b|\b(xit|xdescribe|fit|fdescribe)\s*\(|\bskip:\s*true|@?pytest\.(mark\.)?(skip|skipif|xfail|importorskip)\b|@unittest\.(skip|expectedFailure)|\bself\.skipTest\(|\bt\.Skip\(|@(Disabled|Ignore)\b|#\[ignore\]|--reruns\b|\bjest\.retryTimes\b/;
/** They repeat a test until it is green. In other code the same words say how often something else is tried. */
const REPEATED_IN_TESTS = /\bretries:(?!\s*0\b)|\bflaky\(/;
const SUPPRESSED =
	/#\s*(noqa|nosec|type:\s*ignore|ty:\s*ignore|pyright:\s*ignore|pylint:\s*disable|pragma:\s*no cover|ruff:\s*(noqa|ignore)|mypy:\s*ignore-errors|shellcheck\s+disable=)|eslint-disable|biome-ignore|oxlint-disable|@ts-(ignore|expect-error|nocheck)|(istanbul|c8|v8) ignore|\/\/\s*nolint|NOSONAR|rubocop:disable|gitleaks:allow|nosemgrep|prettier-ignore|#!?\[allow\(|@SuppressWarnings/;

/** Text for people may speak of a suppression. It is none there. */
const IS_PROSE = /\.(md|mdx|rst|txt|adoc)$/i;

/** A change of any line in these can turn a check off. */
const SETTINGS =
	/(^|\/)(\.?ruff\.toml|ty\.toml|mypy\.ini|\.mypy\.ini|pytest\.ini|tox\.ini|noxfile\.py|\.coveragerc|\.flake8|\.pylintrc|pyrightconfig\.json|tsconfig[^/]*\.json|biome\.jsonc?|\.eslintrc[^/]*|eslint\.config\.[^/]+|\.?(jest|vitest|playwright|karma|cypress)\.config\.[^/]+|\.pre-commit-config\.ya?ml|\.golangci\.[^/]+|\.?codecov\.ya?ml|\.gitleaks\.toml|_?typos\.toml|\.jscpd\.json|\.dependency-cruiser\.[^/]+|knip\.jsonc?|\.(c8|nyc)rc[^/]*|stryker\.conf(ig)?\.[^/]+|[^/]+\.grit|\.gitattributes|\.rubocop\.yml|phpunit\.xml[^/]*|conftest\.py|\.semgrepignore|\.shellcheckrc|\.husky\/.+|lefthook\.ya?ml)$/;
/** It can skip the tests of its folder and all below, so a new one counts, too. */
const CAN_SKIP = /(^|\/)conftest\.py$/;
/** These hold much else, so only lines that speak of checks count. */
const MIXED_SETTINGS = /(^|\/)(pyproject\.toml|setup\.cfg|package\.json|Cargo\.toml|Makefile|justfile)$/;
const ABOUT_CHECKS =
	/ruff|flake8|lint|mypy|pyright|\bty\b|pytest|cover|fail[_-]under|threshold|max-warnings|ignore|exclude|omit|strict|disable|jest|vitest|biome|"test[^"]*"|\btests?\b|"check[^"]*"/i;
/** Here and below a folder counts by its own name, too: a link in its place leads to files that nobody would ask about. */
const WORKFLOW = /^\.github($|\/(workflows|actions)(\/|$))/i;
/** Whatever else stands there GitHub or its programs act on by themselves. */
const GITHUB = /^\.github(\/|$)/i;
/** What got out once can't be fetched back. */
const SECRETS = /(^|\/)\.gitleaks(\.toml|ignore)$/i;
/** Files that agents are told to go by, with the folders of their skills, prompts and tools: Pi's, and those of others. */
const RULES_FOR_AGENTS =
	/(^|\/)(AGENTS|CLAUDE|GEMINI|CONTRIBUTING)(\.\w+)?\.md$|(^|\/)\.(agents|pi|mcp\.json)(\/|$)|(^|\/)\.(cursor|claude|github\/copilot)[^/]*(\/|$)|^\.github\/(CODEOWNERS|copilot-instructions\.md)$|(^|\/)CODEOWNERS$/i;
const MARKS = /^\.factory\/look-twice(\/|$)/i;
/** They run before every session, the review's too, and set what its shell has: they can bend any test run. */
const SETUP = /^\.factory(\/|$)/i;
/** What a tool writes that keeps packages up to date. */
const PACKAGE_LIST =
	/(^|\/)(package(-lock)?\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|pyproject\.toml|uv\.lock|poetry\.lock|Pipfile(\.lock)?|requirements[^/]*\.(txt|in)|setup\.(cfg|py)|Cargo\.(toml|lock)|go\.(mod|sum)|Gemfile(\.lock)?|[^/]+\.gemspec|composer\.(json|lock)|pom\.xml|build\.gradle(\.kts)?|libs\.versions\.toml|Dockerfile[^/]*|docker-compose[^/]*\.ya?ml)$|^\.github\/(workflows|actions)\//;

/** A tool writes them, and they are often big. */
const LOCK_FILE = /(^|\/)([^/]*[.-]lock(\.json|\.yaml|b)?|npm-shrinkwrap\.json|go\.sum)$/;
/** Of the lock files that are read, how their tool writes the name of a package. */
const NAME_IN_LOCK: readonly (readonly [RegExp, RegExp])[] = [
	[/(^|\/)(package-lock|npm-shrinkwrap)\.json$/, /^\s*"node_modules\/(?:[^"]*node_modules\/)?([^"]+)":/],
	[/(^|\/)(uv\.lock|poetry\.lock|[^/]*\.py\.lock)$/, /^name = "([^"]+)"/],
];
/** A list of packages that has no lock file. */
const REQUIREMENTS = /requirements.*\.(txt|in)$/;
/** They can lead to another registry, or let packages run programs while they are installed. */
const PACKAGE_SETTINGS = /(^|\/)(\.npmrc|\.yarnrc\.yml|pnpm-workspace\.yaml|pip\.conf|uv\.toml|\.gitmodules)$/;
const MOST_NAMES = 20;
const MOST_LINES = 5;

/**
 * One sentence for each thing. `isUpdate`: a bot's update of packages, which has no business elsewhere, and whose
 * packages a person has said yes to already.
 */
export function whatIsWeakened(files: readonly ChangedFile[], isUpdate: boolean): readonly string[] {
	const all = files.flatMap((file) => [...inFile(file), ...(isUpdate ? besidesPackages(file) : itsPackages(file))]);
	if (all.length <= MOST) return all;
	return [...all.slice(0, MOST), `${all.length - MOST} more such places: look through the whole change for them.`];
}

export const TESTS_GONE = [/^\S+ has \d+ fewer tests?\.$/, /^It deletes the tests in \S+\.$/];

/**
 * What an agent may say about by itself, in place of a person: tests, silenced checks, their settings, and the texts agents
 * go by. All else decides who is asked and what runs by itself, or nobody could read it.
 */
const FOR_AN_AGENT = [
	/^It (?:silences a check|skips or singles out a test) at /,
	...TESTS_GONE,
	/^It moves the tests in \S+ to \S+, where they may not run\.$/,
	/^It (?:changes|adds|deletes) the settings of the checks in \S+\.$/,
	/^It (?:changes|adds|deletes) the rules in (?:[^\s./][^\s/]*\/)*(?:AGENTS|CLAUDE|GEMINI|CONTRIBUTING)(?:\.\w+)?\.md\.$/,
];
const DOUBT = "A second agent: ";

/** `weakened`: the sentences of `whatIsWeakened`. One that an agent had its say on is a person's from then on. */
export function mayBeSettled(weakened: readonly string[]): boolean {
	return weakened.every((each) => !each.includes(DOUBT) && FOR_AN_AGENT.some((kind) => kind.test(each)));
}

/** `sentence` with why an agent wouldn't settle it. */
export function doubted(sentence: string, why: string): string {
	return saidAbout(sentence, `${DOUBT}${why}`);
}

/** `sentence` with the reason a review gave for it. */
export function explained(sentence: string, reason: string): string {
	return saidAbout(sentence, `The review: ${reason}`);
}

/** No sentence holds a line break: behind the only one stands what an agent said about it, which a card may shorten. */
function saidAbout(sentence: string, words: string): string {
	return `${sentence}\n${words.replace(/\s+/g, " ")}`;
}

function inFile(file: ChangedFile): readonly string[] {
	const added = linesOf(file.patch, "+");
	const removed = linesOf(file.patch, "-");
	// What it guards comes first: a folder of that name may hold a workflow or a skill.
	const [isGuarded] = GUARDED.filter(([kind]) => placeIn(kind, file) !== undefined);
	if (TEST_FILE.test(file.name) && file.status === "removed" && isGuarded === undefined)
		return [`It deletes the tests in ${file.name}.`];
	return [
		...aboutTheFile(file),
		...aboutItsTests(file, added, removed),
		...(IS_PROSE.test(file.name) ? [] : added.flatMap((line) => aboutTheLine(file, line))),
		...aboutTheRules(file, [...added, ...removed]),
	];
}

function aboutTheFile({ name, previousName, changes, patch }: ChangedFile): readonly string[] {
	const isMovedAway = previousName !== null && TEST_FILE.test(previousName) && !TEST_FILE.test(name);
	const isUnread = patch === null && changes > 0 && !LOCK_FILE.test(name);
	return [
		...(isMovedAway ? [`It moves the tests in ${previousName} to ${name}, where they may not run.`] : []),
		...(isUnread ? [`${name} is too big to look through: ${changes} lines changed.`] : []),
	];
}

function aboutItsTests({ name }: ChangedFile, added: readonly Line[], removed: readonly Line[]): readonly string[] {
	const fewer = removed.filter(isTestCase).length - added.filter(isTestCase).length;
	return fewer > 0 ? [`${name} has ${fewer} fewer ${fewer === 1 ? "test" : "tests"}.`] : [];
}

function aboutTheLine({ name }: ChangedFile, { number, text }: Line): readonly string[] {
	const place = `${name}:${number}`;
	const isSkipped = SKIPPED.test(text) || (REPEATED_IN_TESTS.test(text) && TEST_FILE.test(name));
	return [
		...(isSkipped ? [`It skips or singles out a test at ${place}: ${short(text)}`] : []),
		...(SUPPRESSED.test(text) ? [`It silences a check at ${place}: ${short(text)}`] : []),
	];
}

/** What a review has to give a reason for wherever it changes, with the words before and after its place. */
const GUARDED: readonly (readonly [RegExp, string, string])[] = [
	[WORKFLOW, "the workflow ", ""],
	[MARKS, "", ", which names what a second agent or a person has to look at"],
	[SETUP, "", ", which gets the folder ready that its tests run in"],
	[RULES_FOR_AGENTS, "the rules in ", ""],
	[GITHUB, "", ", which GitHub goes by"],
	[SECRETS, "the search for secrets in ", ""],
];

function aboutTheRules(file: ChangedFile, changed: readonly Line[]): readonly string[] {
	for (const [kind, before, after] of GUARDED) {
		const place = placeIn(kind, file);
		if (place) return [whatHappensTo(file, place, before, after)];
	}
	const settings = placeIn(SETTINGS, file) ?? mixedSettingsIn(file, changed);
	// New settings can only add to the checks, unless they can skip tests.
	if (!settings || (file.status === "added" && !CAN_SKIP.test(settings))) return [];
	return [whatHappensTo(file, settings, "the settings of the checks in ", "")];
}

function whatHappensTo(file: ChangedFile, place: string, before: string, after: string): string {
	const { name, previousName, status, changes, patch } = file;
	const [target] = linesOf(patch, "+");
	if (file.isLink && target) return `It ${verb(status)} ${place}, a link to ${short(target.text)}.`;
	if (status === "renamed" && previousName !== null)
		return `It moves ${before}${previousName} to ${name}${changes > 0 ? " and changes it" : ""}.`;
	return `It ${verb(status)} ${before}${place}${after}.`;
}

/** Whether it could be a link by its text: one line without an end. */
export function mayBeALink({ patch }: ChangedFile): boolean {
	return linesOf(patch, "+").length === 1 && patch?.endsWith("\\ No newline at end of file") === true;
}

/** Where a file is one of `kind`: by its name, or by the one it had. What moves away is gone from where it counted. */
function placeIn(kind: RegExp, { name, previousName }: ChangedFile): string | undefined {
	return [name, previousName ?? ""].find((each) => kind.test(each));
}

function mixedSettingsIn(file: ChangedFile, changed: readonly Line[]): string | undefined {
	if (speaksOfChecks(file, changed)) return file.name;
	return MIXED_SETTINGS.test(file.name) ? undefined : placeIn(MIXED_SETTINGS, file);
}

function speaksOfChecks({ name, patch }: ChangedFile, lines: readonly Line[]): boolean {
	return MIXED_SETTINGS.test(name) && (patch === null || lines.some(({ text }) => ABOUT_CHECKS.test(text)));
}

function besidesPackages({ name }: ChangedFile): readonly string[] {
	return PACKAGE_LIST.test(name) ? [] : [`It updates packages, but changes ${name} too.`];
}

/** What it brings of other people's code. No agent may settle these (`FOR_AN_AGENT`). */
function itsPackages(file: ChangedFile): readonly string[] {
	const settings = placeIn(PACKAGE_SETTINGS, file);
	const risk = ", which can lead to another registry or let packages run programs";
	if (settings) return [whatHappensTo(file, settings, "", risk)];
	if (LOCK_FILE.test(file.name)) return inLockFile(file);
	if (!REQUIREMENTS.test(file.name)) return [];
	const lines = linesOf(file.patch, "+").map(({ text }) => text.trim());
	const said = lines.filter((line) => line !== "" && !line.startsWith("#"));
	return said.length === 0 ? [] : [`\`${file.name}\` adds ${listed(said, MOST_LINES)}.`];
}

/** A newer version of a package that is there already brings no new name, so it says nothing. */
function inLockFile({ name, patch }: ChangedFile): readonly string[] {
	const [, written] = NAME_IN_LOCK.find(([kind]) => kind.test(name)) ?? [];
	if (written === undefined || patch === null) return [`\`${name}\` changes. Its packages aren't read.`];
	const namesIn = (sign: "+" | "-") => linesOf(patch, sign).flatMap(({ text }) => written.exec(text)?.[1] ?? []);
	const before = new Set(namesIn("-"));
	const brought = [...new Set(namesIn("+"))].filter((each) => !before.has(each));
	return brought.length === 0 ? [] : [`\`${name}\` brings ${listed(brought, MOST_NAMES)}.`];
}

/** `a`, `b` and `c`; of more than `most`, the first ones and how many more. */
function listed(all: readonly string[], most: number): string {
	const shown = all.slice(0, most).map((each) => `\`${short(each)}\``);
	const more = all.length > most ? [`${all.length - most} more`] : [];
	return new Intl.ListFormat("en-GB").format([...shown, ...more]);
}

type Line = { readonly number: number; readonly text: string };

/** The added (`+`) or removed (`-`) lines, each with its number in the new or the old file. */
export function linesOf(patch: string | null, sign: "+" | "-"): readonly Line[] {
	const starts = sign === "+" ? /^@@ -[\d,]+ \+(\d+)(?:,\d+)? @@/ : /^@@ -(\d+)(?:,\d+)? \+[\d,]+ @@/;
	const lines: Line[] = [];
	let number = 0;
	for (const line of (patch ?? "").split("\n")) {
		const start = starts.exec(line);
		if (start) number = Number(start[1]);
		else if (line.startsWith(sign)) lines.push({ number: number++, text: line.slice(1) });
		else if (line.startsWith(" ")) number += 1;
	}
	return lines;
}

export function isTestFile(name: string): boolean {
	return TEST_FILE.test(name);
}

function isTestCase({ text }: Line): boolean {
	return TEST_CASE.test(text);
}

function verb(status: string): string {
	return { added: "adds", removed: "deletes" }[status] ?? "changes";
}

export function short(text: string): string {
	const plain = text.trim();
	return plain.length > 120 ? `${plain.slice(0, 120).toWellFormed()}…` : plain;
}
