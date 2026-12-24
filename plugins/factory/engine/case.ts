// One piece of work with everything a decision about it may look at, and the questions the table in flow.ts asks.
// The name of a question is its text in the table.

import { builtIn, type PullWords, repliesIn, verdictIn } from "./reports.ts";
import {
	type Item,
	isPass,
	judges,
	type Loop,
	privateFindings,
	type Run,
	type Settings,
	type Verdict,
} from "./shapes.ts";
import {
	fingerprintOf,
	type Issue,
	isPull,
	needsWork,
	openThreads,
	type Pull,
	problemsOf,
	strangersThreads,
} from "./things.ts";
import { DAY, HOUR, MINUTE } from "./time.ts";

export const MOST_ROUNDS = 3;
export const MOST_OUTSIDER_CARDS = 3;
/** How often work that stepped aside is tried again by itself, and how long it waits at most until then. */
export const MOST_SECOND_TRIES = 2;
const ASIDE_FOR = 6 * HOUR;
/** What others merge costs it no round, but a busy branch could cost an agent for ever. */
export const MOST_CONFLICT_REPAIRS = 10;
const BROUGHT_UP_WITHIN = 10 * MINUTE;

export type Case = {
	readonly item: Item;
	/** `null`: it is no longer open. */
	readonly thing: Issue | Pull | null;
	readonly settings: Settings;
	readonly now: string;
	readonly loopsOn: readonly Loop[];
	/** A person put it on hold. */
	readonly isOnHold: boolean;
	/** A person said that it comes before all else. */
	readonly isFirst: boolean;
	/** Whoever wrote it could write to the repository when it was looked at last, and can't now. */
	readonly itsAuthorLeft: boolean;
	/** Everybody on GitHub can read the repository. */
	readonly isPublic: boolean;
	/** The default branch is red, so nothing is merged into it. */
	readonly isHeldByMain: boolean;
	/** The newest commit of the default branch. */
	readonly mainNow: string;
	/** What else stepped aside and was tried again often enough. */
	readonly alsoAside: readonly Item[];
	/** One card asks about all that stepped aside: not while another is open, nor while the last try of one still goes on. */
	readonly mayAskAboutAside: boolean;
	readonly freeAgents: number;
	/** Why the disk has no room for one more folder; empty: it has. */
	readonly noFolder: string;
	/** How many more questions about outsiders may be open. */
	readonly freeCards: number;
	/** How the session of this item ended, when it did. */
	readonly run: Run | null;
	/** The pull request that solves an issue or a ticket. */
	readonly ownPull: "open" | "merged" | "closed" | "none";
	/** Its branch is on GitHub. Only looked at when a coding session ended. */
	readonly isPushed: boolean;
	/** The work whose newest commit was read here before it was sent, if this commit is that one. */
	readonly readHere: Item | null;
};

export type Question = (about: Case) => boolean;

export function pullOf({ item, thing }: Case): Pull {
	if (thing === null || !isPull(thing)) throw new TypeError(`${item.key} was not read as a pull request`);
	return thing;
}

export function issueOf({ item, thing }: Case): Issue {
	if (thing === null || isPull(thing)) throw new TypeError(`${item.key} was not read as an issue`);
	return thing;
}

/** Only what a finished review of exactly this head reported. */
export function verdictOf(about: Case): Verdict | null {
	const { run, item, thing } = about;
	if (run === null || !judges(run.task) || thing === null) return null;
	const read = verdictIn(run, item, !thing.trusted, item.unsent !== null);
	return read.fault === undefined ? read.value : null;
}

export function nothingToDo({ run }: Case): string | null {
	const built = run === null ? null : builtIn(run);
	return built?.kind === "nothing to do" ? built.reason : null;
}

/** The title and the text of a pull request that is still to be opened. */
export function pullTextOf({ run }: Case): PullWords | null {
	const built = run === null ? null : builtIn(run);
	return built?.kind === "pull request" ? built : null;
}

/** Why the report of the session could not be used; empty: nothing was wrong with it, or there was none. */
export function faultOfReport(about: Case): string {
	const { run, item, thing } = about;
	if (run === null || thing === null) return "";
	if (pullTextOf(about) !== null && !about.isPushed) return "It pushed no branch.";
	if (judges(run.task)) return verdictIn(run, item, !thing.trusted, item.unsent !== null).fault ?? "";
	return run.unreadable ?? "";
}

/** What its checks keep a merge waiting for; `null`: nothing. */
export function whatItsChecksHold({ checks }: Pull): string | null {
	if (checks === "running") return "its checks still run";
	return checks === "red" ? "its checks fail" : null;
}

/** Why the pull request can't be merged now, in plain words. */
export function hindrancesOf(about: Case): readonly string[] {
	const pull = pullOf(about);
	const checks = whatItsChecksHold(pull);
	const reasons: readonly (readonly [string, boolean])[] = [
		["the factory leaves it alone", pull.leftAlone !== null],
		["it is a draft", pull.draft],
		[`the checks of ${pull.base} fail`, about.isHeldByMain],
		[checks ?? "", checks !== null],
		[`it conflicts with ${pull.base}`, pull.mergeState === "conflict"],
		[`it is behind ${pull.base}`, pull.mergeState === "behind"],
		["comments on it are still open", openThreads(pull).length > strangersThreads(pull).length],
		["somebody asked for changes", pull.changesRequested || pull.remarks.length > 0],
		["the repository demands an approval by somebody else", pull.needsApproval],
		["a rule of the repository holds it back", pull.mergeState === "blocked" && !pull.needsApproval],
	];
	return reasons.filter(([, holds]) => holds).map(([reason]) => reason);
}

export function always(): boolean {
	return true;
}

/** `item` as it was stored: it says how things stood when it was looked at last. */
export function hasItsAuthorLeft({ isByOutsider }: Item, thing: Case["thing"]): boolean {
	return !isByOutsider && thing?.trusted === false;
}

export function itsAuthorLostWriteAccess(about: Case): boolean {
	return about.itsAuthorLeft;
}

/** Not to exactly this text and commit. */
export function anOutsiderWroteItAndNobodySaidYes({ item, thing }: Case): boolean {
	return thing !== null && !thing.trusted && item.shown !== fingerprintOf(thing);
}

/** Whoever tries an update runs new code of other projects. In a public repository a person says yes to that first. */
export function anUpdateIsToBeAllowed({ item, thing, isPublic }: Case): boolean {
	return thing !== null && isPull(thing) && thing.isUpdate && isPublic && item.shown !== fingerprintOf(thing);
}

function aPersonHasToSayYes(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) || anUpdateIsToBeAllowed(about);
}

/** The card shows another text or commit than there is now. */
export function whatWasShownChanged(about: Case): boolean {
	return aPersonHasToSayYes(about);
}

/** Whoever wrote it may write to the repository by now, or an update is no longer public. */
export function nobodyHasToBeAskedAnyMore({ thing, isPublic }: Case): boolean {
	return thing?.trusted === true && !(isPull(thing) && thing.isUpdate && isPublic);
}

/** Whoever changes their text again and again gets nobody a card each time. */
function wasAskedToday({ item: { askedAt }, thing, now }: Case): boolean {
	return thing?.trusted === false && askedAt !== null && Date.parse(now) - Date.parse(askedAt) < DAY;
}

/** The new text waits for a day after the last card, or for a yes to the old one. */
export function anotherCardWaits(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) && wasAskedToday(about);
}

export function whatWasShownChangedAndACardMayCome(about: Case): boolean {
	return whatWasShownChanged(about) && !wasAskedToday(about);
}

export function anOutsiderWroteItAndACardMayCome(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) && about.freeCards > 0 && !wasAskedToday(about);
}

export function anAgentMayStart(about: Case): boolean {
	const hasRoom = about.freeAgents > 0 && about.noFolder === "";
	return hasRoom && !aPersonHasToSayYes(about) && !isBeingBroughtUp(about);
}

/** Green, or there are none. */
function itsChecksAreFine(about: Case): boolean {
	return ["green", "none"].includes(pullOf(about).checks);
}

/**
 * Also while they run: agents run the tests before they push, so the checks seldom turn red. An outsider's change and an
 * update's new packages are left alone until the checks are done.
 */
export function itsChecksAllowAReview(about: Case): boolean {
	const { checks, trusted, isUpdate } = pullOf(about);
	return itsChecksAreFine(about) || (checks === "running" && trusted && !isUpdate);
}

export function anOutsiderWroteItAndItsChecksAreFine(about: Case): boolean {
	return anOutsiderWroteItAndACardMayCome(about) && itsChecksAreFine(about);
}

export function itIsAnUpdateAndFewAreAskedAbout(about: Case): boolean {
	return anUpdateIsToBeAllowed(about) && about.freeCards > 0;
}

export function itIsAnUpdateAndItsChecksAreFine(about: Case): boolean {
	return itIsAnUpdateAndFewAreAskedAbout(about) && itsChecksAreFine(about);
}

export function itsChecksAllowAReviewAndAnAgentMayStart(about: Case): boolean {
	return itsChecksAllowAReview(about) && anAgentMayStart(about);
}

export function aPersonStoppedIt({ run }: Case): boolean {
	return run?.ended === "stopped";
}

export function triesAreLeft({ item, settings }: Case): boolean {
	return item.tries + 1 < settings.tries;
}

export function itIsAnIssueAgain({ item }: Case): boolean {
	return item.kind === "issue";
}

export function itWasReopenedAfterTheMerge(about: Case): boolean {
	const { item, thing } = about;
	if (item.kind !== "issue" || thing === null) return false;
	const { reopenedAt } = issueOf(about);
	return reopenedAt !== null && Date.parse(reopenedAt) > Date.parse(item.since);
}

export function itsPullIsOpen({ ownPull }: Case): boolean {
	return ownPull === "open";
}

export function itsPullWasClosed({ ownPull }: Case): boolean {
	return ownPull === "closed";
}

export function itsPullWasMerged({ ownPull }: Case): boolean {
	return ownPull === "merged";
}

export function itsPullIsGone({ ownPull }: Case): boolean {
	return ownPull === "closed" || ownPull === "none";
}

export function aPullRequestWasHandedIn(about: Case): boolean {
	return about.isPushed && pullTextOf(about) !== null;
}

export function aTicketNeedsNothing(about: Case): boolean {
	return about.item.kind === "ticket" && nothingToDo(about) !== null;
}

export function anIssueNeedsNothing(about: Case): boolean {
	return about.item.kind !== "ticket" && nothingToDo(about) !== null;
}

export function theHeadMoved(about: Case): boolean {
	return about.item.head !== pullOf(about).head;
}

export function someoneTrustedMovedTheHead(about: Case): boolean {
	return theHeadMoved(about) && pullOf(about).trusted;
}

export function theReviewPassed(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && isPass(verdict);
}

/** It touches files that a person marked, and only its first reviewer has seen it. A stranger's change is never merged by us. */
export function itPassedOnceAndIsSensitive(about: Case): boolean {
	return theReviewPassed(about) && about.item.sensitive.length > 0 && pullOf(about).trusted;
}

/** Exactly this commit passed its review, and that stands on GitHub. */
export function itPassedOnce({ item, thing }: Pick<Case, "item" | "thing">): boolean {
	return thing !== null && isPull(thing) && item.passedHead === thing.head;
}

export function itPassedOnceAndAnAgentMayLookAgain(about: Case): boolean {
	return itPassedOnce(about) && itsChecksAllowAReviewAndAnAgentMayStart(about);
}

export function theReviewFoundSomething(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && !isPass(verdict);
}

export function itIsOursAndBroken(about: Case): boolean {
	const pull = pullOf(about);
	return pull.ours && problemsOf(pull).length > 0;
}

export function itIsOursAndNeedsWork(about: Case): boolean {
	return pullOf(about).ours && !everythingIsRepairedOrAnswered(about);
}

export function everythingIsRepairedOrAnswered(about: Case): boolean {
	return !needsWork(pullOf(about)) && !aWeaknessIsKnown(about) && !itsSetupStillFails(about) && !aWishIsOpen(about);
}

/** A person sent it back, and no repair is done with their words yet. */
function aWishIsOpen({ item }: Case): boolean {
	return item.sentBack === "waiting" || item.sentBack === "given";
}

/** The repair that was given their words pushed something, or said in a remark why not. */
export function theWishWasMet(about: Case): boolean {
	const { item, run } = about;
	if (item.sentBack !== "given" || run === null) return false;
	return theHeadMoved(about) || repliesIn(run).some(({ thread }) => thread === null);
}

/** Until it works in the folder of a repair: once it may have failed by chance, such as a download that broke off. */
function itsSetupStillFails({ item, run }: Case): boolean {
	return item.setupFails !== null && run?.setupWorks !== true;
}

/**
 * Nothing else is known against it, and nobody repaired it yet: an earlier session may have left a repair in its folder
 * that it never pushed, and the setup works there for that.
 */
export function onlyItsSetupIsToRepair(about: Case): boolean {
	const { setupFails, tries } = about.item;
	const isAllElseFine = !(needsWork(pullOf(about)) || aWeaknessIsKnown(about) || aWishIsOpen(about));
	return setupFails !== null && tries === 0 && isAllElseFine;
}

/** So nobody could run its tests: it is repaired before anybody reviews it. */
export function onlyItsOwnSetupFails({ run }: Case): boolean {
	return run?.setupFails !== undefined;
}

/** A review told it to the owner only. It holds until another review finds it gone. */
export function aWeaknessIsKnown({ item }: Case): boolean {
	return item.secret !== null;
}

export function theReviewFoundAWeakness(about: Case): boolean {
	const verdict = verdictOf(about);
	return verdict !== null && privateFindings(verdict).some(({ blocking }) => blocking);
}

/** It passed, but there is no merge card of ours that could tell the owner what the review said to them only. */
export function theReviewTellsOfOthersWork(about: Case): boolean {
	const verdict = verdictOf(about);
	if (verdict === null || !isPass(verdict) || pullOf(about).ours) return false;
	const wasToldBefore = about.item.state === "second-look" && about.item.told !== null;
	return wasToldBefore || privateFindings(verdict).length > 0;
}

export function itPassedAndTheOwnerKnows(about: Case): boolean {
	return about.item.told !== null && !aWeaknessIsKnown(about) && !pullOf(about).ours;
}

export function itIsOursToChange(about: Case): boolean {
	return pullOf(about).ours;
}

/** A yes there says its author was told, which leads towards a merge. */
export function itIsNotOursAndTheOwnerWasTold(about: Case): boolean {
	const { kind, told, secret } = about.item;
	return kind === "pull" && (told !== null || secret !== null) && !pullOf(about).ours;
}

/** And GitHub has worked out that there is no conflict. */
export function nothingIsLeftToRepair(about: Case): boolean {
	return everythingIsRepairedOrAnswered(about) && pullOf(about).mergeState !== "unknown";
}

/** What a person sends it back for is repaired all the same. */
export function itIsOursAndHadAllItsRounds(about: Case): boolean {
	const hadAll = roundsSoFar(about) >= MOST_ROUNDS || hadAllItsConflicts(about);
	return pullOf(about).ours && hadAll && about.item.sentBack !== "waiting" && !isWaitedFor(about);
}

export function hadAllItsConflicts(about: Case): boolean {
	return about.item.conflictRepairs >= MOST_CONFLICT_REPAIRS && onlyItsConflictIsToRepair(about);
}

/** Its repair brought no new commit, only answers, and something is to be repaired again. */
export function itIsOursAndWasSentBackAtTheSameCommit(about: Case): boolean {
	const { head, repairedHead, sentBack } = about.item;
	const isAtTheSame = repairedHead !== null && repairedHead === head && sentBack !== "waiting";
	// A conflict that came since is something new, whatever the last repair left as it was.
	return pullOf(about).ours && isAtTheSame && !onlyItsConflictIsToRepair(about) && !isWaitedFor(about);
}

/**
 * Nothing speaks against it but red checks, or that it is behind: what is new on its target may be all it lacks. Not an
 * update: a person's yes to that holds for its commit. And not while its target is red: it would get that fault, too.
 */
export function itIsOursAndMayLackOnlyWhatIsNewOnItsTarget(about: Case): boolean {
	const { broughtUpFrom } = about.item;
	const pull = pullOf(about);
	const wasAsked = broughtUpFrom === "" || broughtUpFrom === pull.head;
	if (!pull.ours || pull.isUpdate || about.isHeldByMain || wasAsked || hasElseToRepair(about)) return false;
	// Red again after it got them, it is its own fault, however often its target moved on.
	return pull.checks === "red"
		? broughtUpFrom === null && pull.mergeState !== "conflict"
		: pull.mergeState === "behind";
}

/** Something beside its checks and how it stands to its target. */
function hasElseToRepair(about: Case): boolean {
	const { secret, sentBack, setupFails } = about.item;
	const isKnown = secret !== null || sentBack === "waiting" || setupFails !== null;
	return isKnown || needsWork({ ...pullOf(about), checks: "none", mergeState: "clean" });
}

/** While its target is red, that may be all that is wrong with it, and it can't be merged before: no agent for that. */
export function itWaitsForItsTarget(about: Case): boolean {
	return about.isHeldByMain && itIsOursAndNeedsWork(about) && !hasElseToRepair(about);
}

/** GitHub says yes at once and does it a moment later. If nothing came of it, an agent goes on. */
export function isBeingBroughtUp({ item, thing, now }: Case): boolean {
	const isAsked = thing !== null && isPull(thing) && item.broughtUpFrom === thing.head;
	return isAsked && Date.parse(now) - Date.parse(item.since) < BROUGHT_UP_WITHIN;
}

function isWaitedFor(about: Case): boolean {
	return isBeingBroughtUp(about) || itWaitsForItsTarget(about);
}

export function gitHubBroughtItUp(about: Case): boolean {
	return theHeadMoved(about) && about.item.broughtUpFrom === about.item.head;
}

/** All else that its repair was given is answered or repaired: what is left is a check it didn't get. */
export function onlyItsChecksTurnedRedMeanwhile(about: Case): boolean {
	const pull = pullOf(about);
	const besides = { ...about, thing: { ...pull, checks: "green" as const } };
	return !about.item.redAtRepair && pull.checks === "red" && everythingIsRepairedOrAnswered(besides);
}

/** The default branch moved on, which may be all it needed, or it waited long enough, or a person wants it first. */
export function itIsTimeToTryAgain({ item, now, mainNow, isOnHold, isFirst }: Case): boolean {
	const { secondTries, asideAt, since } = item;
	if (isOnHold || secondTries >= MOST_SECOND_TRIES) return false;
	const hasMainMoved = secondTries === 0 && asideAt !== mainNow;
	// While the default branch is red nothing is merged, so for its repair there is nothing to wait for.
	return item.kind === "main" || isFirst || hasMainMoved || Date.parse(now) - Date.parse(since) >= ASIDE_FOR;
}

export function itIsTimeToTryAgainAndItNeedsWork(about: Case): boolean {
	return itIsTimeToTryAgain(about) && itIsOursAndNeedsWork(about);
}

export function itWasTriedAgainOftenEnoughAndACardMayCome({ item, isOnHold, mayAskAboutAside }: Case): boolean {
	return item.secondTries >= MOST_SECOND_TRIES && !isOnHold && mayAskAboutAside;
}

/**
 * What others merge says nothing about the change, so a repair for nothing but a conflict is no round: only where the
 * same is to be repaired once more though the default branch stood still.
 */
export function roundsSoFar(about: Case): number {
	const { rounds, conflictAt } = about.item;
	return rounds + (conflictAt === about.mainNow && onlyItsConflictIsToRepair(about) ? 1 : 0);
}

export function onlyItsConflictIsToRepair(about: Case): boolean {
	const pull = pullOf(about);
	const isApart = pull.mergeState === "conflict" || pull.mergeState === "behind";
	return isApart && everythingIsRepairedOrAnswered({ ...about, thing: { ...pull, mergeState: "clean" } });
}

export function itIsOursAndAnAgentMayStart(about: Case): boolean {
	return pullOf(about).ours && anAgentMayStart(about) && !itWaitsForItsTarget(about);
}

export function itMayBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	const wasReviewed = about.item.head === pull.head;
	return pull.ours && wasReviewed && pull.mergeState === "clean" && hindrancesOf(about).length === 0;
}

export function itMayBeMergedWithoutAsking(about: Case): boolean {
	const { item, settings } = about;
	const pull = pullOf(about);
	const isPlain =
		pull.checks === "green" && item.weakened.length === 0 && item.told === null && item.sentBack === null;
	const nobodyObjects = strangersThreads(pull).length === 0;
	return itMayBeMerged(about) && settings.merge === "by-itself" && isPlain && nobodyObjects;
}

export function itMayNotBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	return !pull.ours || hindrancesOf(about).length > 0;
}
