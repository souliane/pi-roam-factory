// Decides what happens next. No GitHub, no clock, no disk: the same input always gives the same decision.

import {
	asideAfter,
	asideBeside,
	askedAtAfter,
	isAsidesCard,
	namedOnItsCard,
	noteAfter,
	passedHeadAfter,
	repairAfter,
	roundsAfter,
	setupFailsAfter,
	shownAfter,
	triesAfter,
	unsentAfter,
} from "./after.ts";
import { isBehind, privateFor, pullToOpen, ticketOf, whoseCommitItIs, wishBehind } from "./behind.ts";
import { cardFor, takingBack } from "./cards.ts";
import { type Case, MOST_OUTSIDER_CARDS, pullOf, pullTextOf, verdictOf, whatWasShownChanged } from "./case.ts";
import { whatItsReviewLeft } from "./case-here.ts";
import { itsRepairsAreOver } from "./case-repairs.ts";
import { factsFor } from "./facts.ts";
import { CARDS, type Deed, type Event, isARefusal, nextRow, type Row, refusalOf, stepOf, TASKS } from "./flow.ts";
import { heardStep, readingOf, sentBackAfter, wished } from "./heard.ts";
import { asItWouldBe } from "./here.ts";
import { keyOf } from "./identity.ts";
import { asSeen, hasItsAuthorLeft, newItem } from "./item.ts";
import { learntAfter } from "./lessons.ts";
import { finishedIn, isAMergeOfOurs, onTheirWay, whyNotBegun } from "./line.ts";
import { whatIsPrivateIn } from "./privacy.ts";
import { isHeldByMain, isTheRepairOfMain, newestFor, repairsMain } from "./red-main.ts";
import { isAnAnswer, isShownByGitHub } from "./row.ts";
import {
	type Action,
	type CardAnswer,
	DONE,
	type Item,
	judges,
	type Loop,
	loopOf,
	MOST_AGENTS,
	type PullToOpen,
	type ReviewToPost,
	type Run,
	type Seen,
	type Start,
	type Step,
	type Task,
	type Ticket,
	type TickInput,
	type Warn,
} from "./shapes.ts";
import { type Issue, isPull, type Pull } from "./things.ts";
import { DAY } from "./time.ts";
import { foundUnderSteps, toldAfter } from "./told.ts";
import { Trouble } from "./trouble.ts";
import { nameOf, noteOf } from "./words.ts";

const KEEP_DONE = 30 * DAY;

/** What each loop works on. */
export const KINDS: Readonly<Record<Loop, readonly Item["kind"][]>> = {
	code: ["issue", "ticket", "main"],
	review: ["pull"],
	ship: ["pull"],
};

const DUE: Readonly<Record<Loop, Event>> = {
	code: "Coding is due",
	review: "Reviewing is due",
	ship: "Shipping is due",
};

const VERBS: Readonly<Record<Task, string>> = {
	code: "Build",
	review: "Review",
	second: "Look again at",
	ship: "Repair",
};

/** What the sessions handed in and nobody posted, by item: why it stops the work, or what it leaves to a person. */
export type Unposted = {
	readonly refused: ReadonlyMap<string, Trouble>;
	readonly forPerson: ReadonlyMap<string, string>;
};

export type MergeToDo = { readonly item: Item; readonly head: string };

/** What a session just handed in, whose one commit is still to be made. */
export type HandedIn = {
	readonly item: Item;
	/** `null`: it was handed in before, and its commit could not be made then. */
	readonly run: Run | null;
};

/** Where all work of a repository stands, and what is to be done. The steps change it, one after the other. */
export class Decision {
	readonly items: Map<string, Item>;
	readonly actions: Action[] = [];
	readonly log: string[] = [];
	readonly steps: Step[] = [];
	readonly warnings: Warn[] = [];
	/** What the engine itself still has to do on GitHub. */
	readonly pulls: PullToOpen[] = [];
	readonly reviews: ReviewToPost[] = [];
	readonly merges: MergeToDo[] = [];
	readonly bringUps: Item[] = [];
	readonly closings: Item[] = [];
	readonly handedIn: HandedIn[] = [];
	/** What was read here and passed. */
	readonly toSend: Item[] = [];
	/** The pull requests of which GitHub is still to hear that they were read. */
	readonly wereRead: { readonly item: Item; readonly pull: Pull }[] = [];

	/** Pull requests that were merged a moment ago, and what they were opened for: what was read before knows neither. */
	readonly #mergedNow = new Set<string>();
	readonly #given: TickInput;
	readonly #seen: Seen;
	readonly #unposted: Unposted;

	constructor(given: TickInput, seen: Seen, unposted: Unposted = { refused: new Map(), forPerson: new Map() }) {
		this.#unposted = unposted;
		this.#given = given;
		this.#seen = seen;
		this.items = new Map(given.items.map((item) => [item.key, item]));
	}

	/** Takes every piece of work as far as it goes now. */
	decide(): void {
		const { endings, things, repository } = this.#seen;
		for (const [key, ending] of endings) {
			const item = this.items.get(key);
			if (item)
				this.step(ending === "merged" ? "merged on GitHub" : "closed or taken back", this.caseOf(item, null));
		}
		const isFirst = (thing: Issue | Pull) => this.#given.first.includes(keyOf(thing, repository.name));
		// They get the free agents before the others.
		for (const thing of [...things].sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)))) {
			const key = keyOf(thing, repository.name);
			const item = this.items.get(key) ?? newItem(key, thing, this.#given.now);
			this.#goOn(item, isPull(thing) ? this.#asTheFactorySeesIt(thing) : thing);
		}
		this.#dropCardsOfWorkThatWentOn();
		this.#warnAboutApprovals();
		this.#forgetWhatIsLongDone();
	}

	/** Stuck work whose pull request is open again goes on, whichever loop sees that: the other one looks at issues alone. */
	#dropCardsOfWorkThatWentOn(): void {
		const isStill = ({ kind, state }: Item) => kind !== "pull" && (state === "stuck" || state === "aside");
		for (const item of [...this.items.values()].filter(isStill))
			if (this.#ownPullOf(item) === "open") this.step("seen open", this.caseOf(item, null));
	}

	/** `said`: the reason GitHub or git gave; `words`: what a person wrote on a card. */
	step(event: Event, about: Case, said = "", words = ""): Case {
		let now = about;
		for (let row = nextRow(event, now); row; row = nextRow(event, now))
			now = this.#take(row, event, now, { said, words });
		this.items.set(now.item.key, now.item);
		if (now.item.kind === "pull" && now.item.state === "merged" && about.item.state !== "merged")
			this.#endWorkBehind(about);
		return now;
	}

	/** What a merged pull request was opened for is done with it, whichever loop hears of the merge first. */
	#endWorkBehind({ item: { key, branch }, thing }: Case): void {
		const isIts = isBehind(branch, thing !== null && isPull(thing) ? thing.closes : []);
		for (const item of [...this.items.values()].filter((each) => isIts(each) && each.state === "proposed")) {
			this.#mergedNow.add(key).add(item.key);
			this.step("seen open", this.caseOf(item, null));
		}
	}

	/** What all others wait for, and what has no repair left. */
	#withACardOfTheirOwn(): ReadonlySet<string> {
		const { pulls, repository } = this.#seen;
		const keys = pulls.flatMap((pull) => {
			const key = keyOf(pull, repository.name);
			const item = this.items.get(key);
			const its = item && { item, thing: asItWouldBe(item, pull, repository), run: this.#runOf(item) };
			const hasOne = repairsMain(pull, repository) || (its !== undefined && itsRepairsAreOver(its));
			return hasOne ? [key] : [];
		});
		return new Set(keys);
	}

	caseOf(item: Item, thing: Issue | Pull | null): Case {
		const known = thing === null ? item : asSeen(item, thing);
		const { holding } = this.onTheirWay();
		const holdsOthers = holding.some(({ key }) => key === known.key);
		return {
			item: known,
			thing: thing === null ? null : asItWouldBe(known, thing, this.#seen.repository),
			settings: this.#given.settings,
			now: this.#given.now,
			loopsOn: this.#given.loopsOn,
			isOnHold: this.#given.onHold.includes(known.key),
			isFirst: this.#given.first.includes(known.key),
			itsAuthorLeft: hasItsAuthorLeft(item, thing),
			isPublic: this.#seen.repository.isPublic,
			isHeldByMain: thing !== null && isPull(thing) && isHeldByMain(thing, this.#given.items, this.#seen.repository),
			mendsMain:
				thing !== null && isPull(thing) && isTheRepairOfMain(thing, this.#given.items, this.#seen.repository),
			mainNow: newestFor(thing, this.#seen.repository),
			...asideBeside(
				known,
				[...this.items.values()].filter(({ kind }) => KINDS[this.#given.loop].includes(kind)),
				this.#withACardOfTheirOwn(),
			),
			run: this.#runOf(known),
			ownPull: this.#ownPullOf(known),
			isPushed: this.#seen.pushed.has(known.key),
			readHere: whoseCommitItIs(known, thing, [...this.items.values()]),
			goesBefore: holding.find(({ key }) => key !== known.key) ?? null,
			ourMerges: [...this.items.values()].filter(isAMergeOfOurs),
			waitingBehind: holdsOthers ? finishedIn(this.items.values(), this.#given.onHold).length : 0,
			...this.#roomFor(known),
		};
	}

	/** What is on its way to a merge now. */
	onTheirWay(): ReturnType<typeof onTheirWay> {
		return onTheirWay({ given: this.#given, seen: this.#seen, items: this.items });
	}

	#goOn(item: Item, thing: Issue | Pull): void {
		const { unsent } = item;
		// Our own commit is there after a stop right behind the push: the rest of it is still to be said.
		const isKnown = unsent === null || !isPull(thing) || [unsent.before, unsent.commit].includes(thing.head);
		const now = isKnown ? item : this.step("somebody pushed meanwhile", this.caseOf(item, thing)).item;
		let about = this.#hear(this.#takeWhatEnded(this.step("seen open", this.caseOf(now, thing))));
		if (this.#given.loopIsOn && this.#mayGoFurther(about)) about = this.step(DUE[this.#given.loop], about);

		const keepsItsNote = ["aside", "stuck", ...DONE].includes(about.item.state);
		const outdated = about.item.state === "asked" && whatWasShownChanged(about);
		if (!keepsItsNote) this.items.set(item.key, { ...about.item, outdated, note: noteOf(about) });
		this.#dropCardThatStayed(item.key, thing);
	}

	/** It has nobody to hand a person's words to once the factory may change the pull request no more. */
	#dropCardThatStayed(key: string, thing: Issue | Pull): void {
		const item = this.items.get(key);
		if (!(item?.cardStays && isPull(thing) && !thing.ours) || CARDS[item.state] !== undefined) return;
		this.#act({ type: "withdraw", key });
		this.items.set(key, { ...item, cardStays: false });
	}

	#takeWhatEnded(about: Case): Case {
		const { item, thing, run } = about;
		const leftAlone = thing !== null && isPull(thing) ? thing.leftAlone : null;
		const isOurs = thing !== null && isPull(thing) && this.#whatIsPrivateIn(thing) !== null;
		if (thing !== null && leftAlone !== null)
			this.warnings.push({ text: `#${thing.number}: ${leftAlone}`, url: thing.url });
		if (run === null || TASKS[item.state] !== run.task) return about;
		const refusal = leftAlone === null ? this.#unposted.refused.get(item.key) : new Trouble(leftAlone, { isOurs });
		return refusal === undefined
			? this.step("the session ended", about)
			: this.step(refusalOf(refusal), about, refusal.message);
	}

	/** What this tick is about to post or may merge changes GitHub, so whatever depends on it waits for the next one. */
	#mayGoFurther({ item, thing, isOnHold }: Case): boolean {
		if (isOnHold) return false;
		// All of them go together, as one step (`send-line.ts`).
		if (item.state === "ready" && item.unsent !== null) return false;
		if (thing !== null && isPull(thing) && (thing.draft || thing.leftAlone !== null)) return false;
		const isMerging = this.merges.length > 0 || this.bringUps.some(({ state }) => state === "ready");
		const isLater = isMerging && ["ready", "asked-to-merge"].includes(item.state);
		return !(isLater || this.reviews.some((review) => review.item.key === item.key));
	}

	/** Takes in what a person answered on its cards and wrote there. */
	#hear(about: Case): Case {
		const answers = this.#given.answers.filter(({ key }) => key === about.item.key);
		return answers.reduce((now, answer) => this.#heard(now, answer), about);
	}

	#heard(about: Case, answer: CardAnswer): Case {
		const read = readingOf(answer, about);
		if (read === null) return about;
		const { event, words, isWish, isStep } = read;
		const told = isWish ? wished(about, words, event) : about;
		this.items.set(told.item.key, told.item);
		const taken = this.steps.length;
		const after = isStep ? this.step(event, told, "", words) : told;
		if (isStep && isAsidesCard(about.item)) this.#answerTheOthers(about, event, isWish ? words : "");
		// The history keeps the words also where no row moved it.
		if (words !== "" && this.steps.length === taken) this.steps.push(heardStep(after.item, event, words));
		return after;
	}

	/** One card stands for all that stepped aside, so each that it named goes the way of its answer. */
	#answerTheOthers(about: Case, event: Event, wish: string): void {
		for (const other of namedOnItsCard(about)) {
			const thing = this.#seen.things.find((each) => keyOf(each, this.#seen.repository.name) === other.key);
			if (thing === undefined) continue;
			const its = this.caseOf(other, thing);
			this.step(event, wish === "" ? its : wished(its, wish, event), "", wish);
		}
	}

	#take(row: Row, event: Event, before: Case, { said, words }: { said: string; words: string }): Case {
		const moved = { ...before, item: this.#moved(row, event, before, said) };
		const note = noteAfter(row, before, moved, said);
		const { key, state } = before.item;
		const card = CARDS[state];
		const back = card && !isAnAnswer(event) ? takingBack(key, card, row.to) : null;
		const stays = back?.staysForWords ? { cardStays: true } : {};
		const after = { ...moved, item: { ...moved.item, ...stays, note } };

		if (row.to !== state) {
			this.log.push(`${nameOf(after.item)}: ${note}`);
			const own = words === "" ? {} : { words };
			this.steps.push({ ...stepOf(row, before.item, note), ...own, ...foundUnderSteps(before) });
		}
		if (back) this.#act(back);
		if (TASKS[state] && isShownByGitHub(event)) this.#act({ type: "stop", key });
		this.#doWhatItSays(row, before, after);
		return { ...after, ...this.#roomFor(after.item) };
	}

	#moved({ to, and = [] }: Row, event: Event, about: Case, said: string): Item {
		const { item, thing } = about;
		return {
			...item,
			state: to,
			// Only what starts afresh takes a new head: every other state speaks about the commit it was reached with.
			head: to === "found" && thing !== null && isPull(thing) ? thing.head : item.head,
			tries: triesAfter(and, about),
			...roundsAfter({ to, and, event }, about),
			shown: shownAfter(to, event, item, thing),
			askedAt: askedAtAfter(to, event, item, this.#given.now),
			outdated: false,
			sentBack: sentBackAfter(to, and, about),
			...toldAfter(to, about, this.#unposted.forPerson.get(item.key)),
			...learntAfter(to, isARefusal(event), about, [...this.items.values()]),
			since: this.#given.now,
			passedHead: passedHeadAfter(event, about),
			...repairAfter(to, and, about),
			...asideAfter({ to, and, event, said }, about),
			setupFails: setupFailsAfter(to, about),
			unsent: unsentAfter(to, and, about),
			...(and.includes("say that it was read") ? whatItsReviewLeft(about.readHere) : {}),
			// A session gets a folder, and that stays until the clean-up.
			leftovers: TASKS[to] ? "Its folder and its branch are still to be removed." : item.leftovers,
		};
	}

	#doWhatItSays({ and = [] }: Row, before: Case, after: Case): void {
		if (and.includes("ask a person")) this.#act(cardFor(after, this.#seen.repository));
		if (and.includes("start a session")) this.#act(this.#startOf(after));
		const pull = pullTextOf(before);
		this.#doItHere(and, before, after);
		const isSentFirst = and.includes("send exactly this commit");
		if (and.includes("open the pull request") && pull !== null && !isSentFirst)
			this.pulls.push(pullToOpen(after, pull));
		if (and.includes("bring it up to date")) this.bringUps.push(before.item);
		if (and.includes("close the pull request")) this.closings.push(before.item);
		if (and.includes("merge exactly this commit"))
			this.merges.push({ item: after.item, head: after.item.head ?? pullOf(after).head });
		const verdict = verdictOf(before);
		if (and.includes("post the review") && verdict !== null)
			this.reviews.push({
				// As the review read it: `after` has its reasons in the sentences already.
				item: before.item,
				pull: pullOf(after),
				verdict,
				isSecondLook: before.item.state === "second-look",
				begun: before.item.since,
			});
	}

	#doItHere(and: readonly Deed[], { run }: Case, after: Case): void {
		const { item } = after;
		if (and.includes("make the one commit")) this.handedIn.push({ item, run });
		if (and.includes("send exactly this commit")) this.toSend.push(item);
		if (and.includes("say that it was read")) this.wereRead.push({ item, pull: pullOf(after) });
	}

	/** `start` got its folder and is `ready`; `null`: it can't start. */
	prepared(start: Start, ready: Start | null): void {
		this.actions.splice(this.actions.indexOf(start), 1, ...(ready === null ? [] : [ready]));
	}

	#act(action: Action): void {
		this.actions.push(action);
	}

	/** Its folder is still to be made. */
	#startOf(about: Case): Start {
		const { item } = about;
		const task = TASKS[item.state];
		if (task === undefined) throw new TypeError(`${item.key} is ${item.state}: no session works then`);
		return {
			type: "start",
			key: item.key,
			task,
			title: `${VERBS[task]} ${nameOf(item)}${item.number === null ? "" : ` ${item.title}`}`,
			facts: factsFor(
				task,
				about,
				this.#seen.repository.defaultBranch,
				wishBehind(about, { ...this.#seen, tickets: this.#given.tickets, items: this.items }),
			),
			branch: judges(task) ? null : item.branch,
			head: item.head,
			folder: "",
			env: {},
		};
	}

	/** The ticket a piece of work was asked for in, if it was one. */
	ticketBehind({ branch }: Pick<Item, "branch">): Ticket | null {
		return ticketOf(branch, this.#given.tickets, this.#seen.repository);
	}

	/**
	 * In this repository alone, so that no long queue is begun: over all of them the plugin counts (`schedule.ts`). Each
	 * loop has a count of its own, so that builds that wait for room hold no review back, and one whose agent waits for a
	 * person takes no place. And no folder is made that the disk has no room for.
	 */
	#roomFor(item: Item): Pick<Case, "freeAgents" | "freeCards" | "noFolder" | "fullLine"> {
		const { loop, asking = [], folders } = this.#given;
		const others = [...this.items.values()].filter(({ key }) => key !== item.key);
		const takesAPlace = ({ key, state }: Item) => {
			const task = TASKS[state];
			return task !== undefined && loopOf(task) === loop && !asking.includes(key);
		};
		const begun = this.actions.filter(({ type }) => type === "start").length;
		return {
			freeAgents: MOST_AGENTS - [...others, item].filter(takesAPlace).length,
			freeCards: MOST_OUTSIDER_CARDS - others.filter(({ state }) => state === "asked").length,
			noFolder: folders !== undefined && begun >= folders.most ? folders.why : "",
			fullLine: whyNotBegun(item, others, { given: this.#given, seen: this.#seen }),
		};
	}

	/** A run counts for the task and the commit it was started for. */
	#runOf({ key, state, head }: Item): Case["run"] {
		const isIts = (run: TickInput["runs"][number]) =>
			run.key === key && run.task === TASKS[state] && run.head === head;
		return this.#given.runs.find(isIts) ?? null;
	}

	#ownPullOf(item: Item): Case["ownPull"] {
		if (item.kind === "pull") return "none";
		const solvesIt = ({ trusted, isOwnBranch, branch, closes }: Pull) =>
			trusted && ((isOwnBranch && branch === item.branch) || (item.number !== null && closes.includes(item.number)));
		const { pulls, repository, ownPullEndings } = this.#seen;
		const isOpen = (pull: Pull) => !this.#mergedNow.has(keyOf(pull, repository.name));
		if (pulls.some((pull) => solvesIt(pull) && isOpen(pull))) return "open";
		return this.#mergedNow.has(item.key) ? "merged" : (ownPullEndings.get(item.key) ?? "none");
	}

	#asTheFactorySeesIt(pull: Pull): Pull {
		if (this.#wasTakenBack(pull)) return { ...pull, ours: false };
		const found = pull.ours ? this.#whatIsPrivateIn(pull) : null;
		const leftAlone = found && `Its text or a comment on GitHub holds ${found}. Take it out there, now.`;
		return { ...pull, leftAlone: pull.leftAlone ?? leftAlone };
	}

	/** A session writes the text of its pull request and its comments itself, so they are looked at afterwards. */
	#whatIsPrivateIn({ title, body, threads, answers }: Pull): string | null {
		const { viewer } = this.#seen.repository;
		const comments = [...threads.flatMap((thread) => thread.comments), ...answers];
		const own = comments.filter(({ author }) => author === viewer).map(({ text }) => text);
		// What a person wrote on a card may stand there since before, so only what is still to be posted is held to it.
		const priv = { ...privateFor(this.#given, this.#seen.repository), said: [] };
		return whatIsPrivateIn([title, body, ...own].join("\n"), priv);
	}

	/** Nobody wants a session's pull request any more once its issue is closed or has lost the label. */
	#wasTakenBack({ handedOver, branch }: Pull): boolean {
		const isGone = ({ kind, branch: its, state }: Item) =>
			kind !== "pull" && its === branch && (state === "closed" || state === "declined");
		return !handedOver && this.#given.items.some(isGone);
	}

	#warnAboutApprovals(): void {
		const { pulls, repository } = this.#seen;
		const isReady = (pull: Pull) => this.items.get(keyOf(pull, repository.name))?.state === "ready";
		const held = pulls.filter((pull) => pull.ours && pull.needsApproval && isReady(pull));
		if (this.#given.loop !== "ship" || held[0] === undefined) return;
		const numbers = held.map(({ number }) => `#${number}`).join(", ");
		this.warnings.push({
			text: `${repository.name} demands an approval by somebody else, so the factory doesn't merge ${numbers}.`,
			url: held[0].url,
		});
	}

	#forgetWhatIsLongDone(): void {
		const { things, pulls, repository } = this.#seen;
		const open = new Set(things.map((thing) => keyOf(thing, repository.name)));
		const branches = new Set(pulls.map(({ branch }) => branch));
		for (const { key, kind, state, since, branch, leftovers } of [...this.items.values()]) {
			const isOld = Date.parse(this.#given.now) - Date.parse(since) >= KEEP_DONE;
			const isLookedAt = KINDS[this.#given.loop].includes(kind);
			const isStillOpen = open.has(key) || (branch !== null && branches.has(branch));
			if (DONE.includes(state) && isLookedAt && isOld && leftovers === null && !isStillOpen) this.items.delete(key);
		}
	}
}
