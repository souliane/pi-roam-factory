// One piece of work with everything a decision about it may look at, and the questions the table in flow.ts asks.
// The name of a question is its text in the table.

import { whatHolds } from "./hindrances.ts";
import { builtIn, type PullWords, repliesIn, verdictIn } from "./reports.ts";
import {
	type Finding,
	type Item,
	isPass,
	judges,
	type Loop,
	privateFindings,
	type Run,
	type Settings,
	type Verdict,
} from "./shapes.ts";
import { fingerprintOf, type Issue, isPull, needsWork, type Pull, problemsOf, strangersThreads } from "./things.ts";
import { DAY, HOUR, MINUTE } from "./time.ts";
import { mayBeSettled } from "./weakened.ts";

export const MOST_OUTSIDER_CARDS = 3;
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
	/** The pull request that repairs a red default branch: all others wait for it. */
	readonly mendsMain: boolean;
	/** The newest commit of the default branch. */
	readonly mainNow: string;
	/** What else stepped aside and was tried again often enough. */
	readonly alsoAside: readonly Item[];
	/** One card asks about all that stepped aside: not while another is open, nor while the last try of one still goes on. */
	readonly mayAskAboutAside: boolean;
	readonly freeAgents: number;
	/** Why the disk has no room for one more folder; empty: it has. */
	readonly noFolder: string;
	/** Why nothing new is begun: too much that is finished waits to go in; empty: that isn't so. */
	readonly fullLine: string;
	/** How many more questions about outsiders may be open. */
	readonly freeCards: number;
	/** How the session of this item ended, when it did. */
	readonly run: Run | null;
	/** The pull request that solves an issue or a ticket. */
	readonly ownPull: "open" | "merged" | "closed" | "none";
	/** Its branch is on GitHub. Only looked at when a coding session ended. */
	readonly isPushed: boolean;
	/** The work that was read here before it was sent, if this commit is what was sent: one, or all that went out together. */
	readonly readHere: readonly Item[];
	/** Another pull request of the factory's that is on its way to a merge; `null`: none. */
	readonly goesBefore: Item | null;
	/** How many finished pieces wait behind this one; 0: none, or it holds nobody up. */
	readonly waitingBehind: number;
	readonly ourMerges: readonly Item[];
};

export type Question = (about: Case) => boolean;

export function pullOf({ item, thing }: Pick<Case, "item" | "thing">): Pull {
	if (thing === null || !isPull(thing)) throw new TypeError(`${item.key} was not read as a pull request`);
	return thing;
}

export function issueOf({ item, thing }: Case): Issue {
	if (thing === null || isPull(thing)) throw new TypeError(`${item.key} was not read as an issue`);
	return thing;
}

function howItWasRead(about: Case): Parameters<typeof verdictIn>[2] {
	const { item, thing } = about;
	const settlesChecks = item.state === "second-look" && anAgentMaySettleItsChecks(about);
	return {
		nothingWasRun: thing?.trusted !== true,
		isReadFirst: about.isPublic && item.unsent !== null,
		settlesChecks,
	};
}

/** Only what a finished review of exactly this head reported. */
export function verdictOf(about: Case): Verdict | null {
	const { run, item, thing } = about;
	if (run === null || !judges(run.task) || thing === null) return null;
	const read = verdictIn(run, item, howItWasRead(about));
	if (read.fault !== undefined) return null;
	return about.isPublic || !thing.trusted ? read.value : { ...read.value, findings: read.value.findings.map(amongUs) };
}

/**
 * Whoever can read a private repository can read the code with the weakness, too: so one that holds the change up is a finding
 * like any other. A person is told what holds nothing up, since that is mostly about what runs already, and of a key that got
 * out.
 */
function amongUs(finding: Finding): Finding {
	const { isPrivate, blocking, isKeyOut } = finding;
	return { ...finding, isPrivate: isPrivate && (!blocking || isKeyOut === true) };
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
	if (judges(run.task)) return verdictIn(run, item, howItWasRead(about)).fault ?? "";
	return run.unreadable ?? "";
}

/** Why the pull request can't be merged now, in plain words. */
export function hindrancesOf(about: Case): readonly string[] {
	return whatHolds(pullOf(about), about.isHeldByMain).map(({ reason }) => reason);
}

export function always(): boolean {
	return true;
}

export function itsAuthorLostWriteAccess(about: Case): boolean {
	return about.itsAuthorLeft;
}

/** Not to exactly this text and commit. */
export function anOutsiderWroteItAndNobodySaidYes({ item, thing }: Case): boolean {
	return thing !== null && !thing.trusted && item.shown !== fingerprintOf(thing);
}

/** Whoever tries an update runs new code of other projects. A person says yes to that first. */
export function anUpdateIsToBeAllowed({ item, thing }: Case): boolean {
	return thing !== null && isPull(thing) && thing.isUpdate && item.shown !== fingerprintOf(thing);
}

function aPersonHasToSayYes(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) || anUpdateIsToBeAllowed(about);
}

/** The card shows another text or commit than there is now. */
export function whatWasShownChanged(about: Case): boolean {
	return aPersonHasToSayYes(about);
}

/** Whoever wrote it may write to the repository by now. */
export function nobodyHasToBeAskedAnyMore({ thing }: Case): boolean {
	return thing?.trusted === true && !(isPull(thing) && thing.isUpdate);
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

function anOutsiderWroteItAndACardMayCome(about: Case): boolean {
	return anOutsiderWroteItAndNobodySaidYes(about) && about.freeCards > 0 && !wasAskedToday(about);
}

/** The open issues that GitHub's own field names; no word of a text counts. */
export function blockersOf({ thing }: Case): readonly string[] {
	return thing === null || isPull(thing) ? [] : (thing.blockedBy ?? []);
}

export function nothingBlocksItAndAnOutsiderWroteItAndACardMayCome(about: Case): boolean {
	return blockersOf(about).length === 0 && anOutsiderWroteItAndACardMayCome(about);
}

export function nothingBlocksItAndAnAgentMayStart(about: Case): boolean {
	return blockersOf(about).length === 0 && anAgentMayStart(about);
}

function anAgentMayStart(about: Case): boolean {
	const hasRoom = about.freeAgents > 0 && about.noFolder === "" && about.fullLine === "";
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
	const isAllowed = itsChecksAreFine(about) || (checks === "running" && trusted && !isUpdate);
	return isAllowed && (checks === "green" || !isHeldAfterARedRun(about));
}

/**
 * GitHub was asked to merge what is new into a red one, which may turn red again: an hour at most its review waits for
 * green. "none" is not yet then, since GitHub makes its checks a moment after the commit.
 */
function isHeldAfterARedRun({ item: { redAtRepair, broughtUpFrom, since }, now }: Case): boolean {
	return redAtRepair && Boolean(broughtUpFrom) && Date.parse(now) - Date.parse(since) < HOUR;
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

/**
 * An agent may say in a person's place whether less is checked after it: in a private repository whose work is merged
 * without asking, and where it changes neither who is asked nor what runs by itself.
 */
export function anAgentMaySettleItsChecks({ item, thing, settings, isPublic }: Case): boolean {
	const isOurOwn = thing !== null && isPull(thing) && thing.ours && !thing.isUpdate;
	const isItsPlace = isOurOwn && !isPublic && settings.merge === "by-itself" && item.asks.length === 0;
	// A rule that the factory itself learnt holds for all agents from then on: that takes a person's yes.
	return isItsPlace && item.rule === null && item.weakened.length > 0 && mayBeSettled(item.weakened);
}

/**
 * It touches files that a person marked, or its own checks, and only its first reviewer has seen it. A stranger's change is
 * never merged by us.
 */
export function itPassedOnceAndIsLookedAtTwice(about: Case): boolean {
	const isDue = about.item.sensitive.length > 0 || anAgentMaySettleItsChecks(about);
	return theReviewPassed(about) && isDue && pullOf(about).trusted;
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

export function everythingIsRepairedOrAnswered(about: Pick<Case, "item" | "thing" | "run">): boolean {
	return !needsWork(pullOf(about)) && !aWeaknessIsKnown(about) && !itsSetupStillFails(about) && !aWishIsOpen(about);
}

/** A person sent it back, and no repair is done with their words yet. */
function aWishIsOpen({ item }: Pick<Case, "item">): boolean {
	return item.sentBack === "waiting" || item.sentBack === "given";
}

/** The repair that was given their words pushed something, or said in a remark why not. */
export function theWishWasMet(about: Case): boolean {
	const { item, run } = about;
	if (item.sentBack !== "given" || run === null) return false;
	return theHeadMoved(about) || repliesIn(run).some(({ thread }) => thread === null);
}

/** Until it works in the folder of a repair: once it may have failed by chance, such as a download that broke off. */
function itsSetupStillFails({ item, run }: Pick<Case, "item" | "run">): boolean {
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
export function aWeaknessIsKnown({ item }: Pick<Case, "item">): boolean {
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

/** It may clash or not: GitHub works that out a while after its target moved. */
export function itWaitsForGitHubsWord(about: Case): boolean {
	return everythingIsRepairedOrAnswered(about) && pullOf(about).mergeState === "unknown";
}

export function isWaitedFor(about: Case): boolean {
	return isBeingBroughtUp(about) || itWaitsForItsTarget(about) || itWaitsForGitHubsWord(about);
}

export function gitHubBroughtItUp(about: Case): boolean {
	return theHeadMoved(about) && about.item.broughtUpFrom === about.item.head;
}

export function itIsOursAndAnAgentMayStart(about: Case): boolean {
	return pullOf(about).ours && anAgentMayStart(about) && !isWaitedFor(about);
}

export function itMayBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	const isAsReviewed = about.item.head === pull.head && !isBeingBroughtUp(about);
	return pull.ours && isAsReviewed && pull.mergeState === "clean" && hindrancesOf(about).length === 0;
}

/** Its checks may have run without a merge. Not while GitHub is at it, and asked again only while its head stands. */
export function itMayLackAMerge(about: Case): boolean {
	const { head, openedByFactory, openedAt = "" } = pullOf(about);
	const isStale = openedByFactory && about.ourMerges.some(({ since }) => Date.parse(since) > Date.parse(openedAt));
	return isStale && !about.isPublic && (about.item.broughtUpFrom ?? head) === head && itMayBeMerged(about);
}

export function itMayBeMergedWithoutAsking(about: Case): boolean {
	const { item, settings } = about;
	const pull = pullOf(about);
	const isPlain =
		pull.checks === "green" && item.weakened.length === 0 && item.told === null && item.sentBack === null;
	const nobodyObjects = strangersThreads(pull).length === 0;
	return itMayBeMerged(about) && settings.merge === "by-itself" && item.asks.length === 0 && isPlain && nobodyObjects;
}

export function itMayNotBeMerged(about: Case): boolean {
	const pull = pullOf(about);
	return !pull.ours || hindrancesOf(about).length > 0;
}
