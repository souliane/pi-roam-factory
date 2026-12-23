// Decides what happens next. No GitHub, no clock, no disk: the same input always gives the same decision.

import { cardFor, readAnswer } from "./cards.ts";
import { type Case, issueOf, MOST_OUTSIDER_CARDS, pullOf, pullTextOf, verdictOf } from "./case.ts";
import { closing } from "./description.ts";
import { factsFor, isAllowed, titleForAgents, type Wish } from "./facts.ts";
import { CARDS, type Event, isAnAnswer, nextRow, type Row, stepOf, TASKS } from "./flow.ts";
import { decisionAbout, decisionBy, groundworkAfter, privatePassages } from "./groundwork.ts";
import { asIssue, branchFor, keyOf, kindOf } from "./identity.ts";
import { type Private, tellsAWeakness, whatIsPrivateIn } from "./privacy.ts";
import { isHeldByMain } from "./red-main.ts";
import {
	type Action,
	DONE,
	type Finding,
	type Item,
	type Loop,
	type PullToOpen,
	privateFindings,
	type ReviewToPost,
	type Seen,
	type Start,
	type State,
	type Step,
	type Task,
	type TickInput,
	type Verdict,
	type Warn,
} from "./shapes.ts";
import { fingerprintOf, type Issue, isPull, type Pull, type Repository } from "./things.ts";
import { DAY } from "./time.ts";
import { nameOf, noteOf, whyStuck } from "./words.ts";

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

const VERBS: Readonly<Record<Task, string>> = { check: "Check", code: "Build", review: "Review", ship: "Repair" };

/** What the sessions handed in and nobody posted, by item: why it stops the work, or what it leaves to a person. */
export type Unposted = {
	readonly refused: ReadonlyMap<string, string>;
	readonly forPerson: ReadonlyMap<string, string>;
};

export type MergeToDo = { readonly item: Item; readonly head: string };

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
		for (const thing of things) {
			const key = keyOf(thing, repository.name);
			const item = this.items.get(key) ?? newItem(key, thing, this.#given.now);
			this.#goOn(item, isPull(thing) ? this.#asTheFactorySeesIt(thing) : thing);
		}
		this.#warnAboutApprovals();
		this.#forgetWhatIsLongDone();
	}

	/** `said`: the reason GitHub or git gave, or a person's own words. */
	step(event: Event, about: Case, said = ""): Case {
		let now = about;
		for (let row = nextRow(event, now); row; row = nextRow(event, now)) now = this.#take(row, event, now, said);
		this.items.set(now.item.key, now.item);
		return now;
	}

	caseOf(item: Item, thing: Issue | Pull | null): Case {
		const known = thing === null ? item : asSeen(item, thing);
		return {
			item: known,
			thing,
			settings: this.#given.settings,
			loopsOn: this.#given.loopsOn,
			isWantedAsItIs: this.#isWantedAsItIs(known),
			isHeldByMain: thing !== null && isPull(thing) && isHeldByMain(thing, this.#given.items, this.#seen.repository),
			run: this.#runOf(known),
			ownPull: this.#ownPullOf(known),
			isPushed: this.#seen.pushed.has(known.key),
			...this.#roomFor(known),
		};
	}

	#goOn(item: Item, thing: Issue | Pull): void {
		let about = this.#takeWhatEnded(this.step("seen open", this.caseOf(item, thing)));
		const answer = this.#answerFor(about.item);
		if (answer !== null) about = this.step(answer.event, about, answer.words);
		if (this.#given.loopIsOn && this.#mayGoFurther(about)) about = this.step(DUE[this.#given.loop], about);

		const keepsItsNote = about.item.state === "stuck" || DONE.includes(about.item.state);
		if (!keepsItsNote) this.items.set(item.key, { ...about.item, note: noteOf(about) });
	}

	#takeWhatEnded(about: Case): Case {
		const { item, thing, run } = about;
		const leftAlone = thing !== null && isPull(thing) ? thing.leftAlone : null;
		if (thing !== null && leftAlone !== null)
			this.warnings.push({ text: `#${thing.number}: ${leftAlone}`, url: thing.url });
		if (run === null || TASKS[item.state] !== run.task) return about;
		const refusal = leftAlone ?? this.#unposted.refused.get(item.key);
		return refusal === undefined
			? this.step("the session ended", about)
			: this.step("GitHub or git refused", about, refusal);
	}

	/** What this tick is about to post or merge changes GitHub, so whatever depends on it waits for the next one. */
	#mayGoFurther({ item, thing }: Case): boolean {
		if (thing !== null && isPull(thing) && (thing.draft || thing.leftAlone !== null)) return false;
		const waitsForItsReview = this.reviews.some((review) => review.item.key === item.key);
		const waitsForAMerge = item.state === "ready" && this.merges.length > 0;
		return !waitsForItsReview && !waitsForAMerge;
	}

	#take(row: Row, event: Event, before: Case, said: string): Case {
		const moved = { ...before, item: this.#moved(row, event, before, said) };
		const note = row.to === "stuck" ? whyStuck(before, said) : noteOf(moved);
		const after = { ...moved, item: { ...moved.item, note } };
		const { key, state } = before.item;

		if (row.to !== state) {
			this.log.push(`${nameOf(after.item)}: ${note}`);
			this.steps.push(stepOf(row, before.item, note));
		}
		if (CARDS[state] && !isAnAnswer(event)) this.#act({ type: "withdraw", key });
		if (TASKS[state] && (event === "merged on GitHub" || event === "closed or taken back"))
			this.#act({ type: "stop", key });
		this.#doWhatItSays(row, before, after);
		return { ...after, ...this.#roomFor(after.item) };
	}

	#moved({ to, and = [] }: Row, event: Event, about: Case, said: string): Item {
		const { item, thing } = about;
		const fromZero = and.includes("count from zero");
		const aRound = and.includes("count a round");
		return {
			...item,
			state: to,
			// Only what starts afresh takes a new head: every other state speaks about the commit it was reached with.
			head: to === "found" && thing !== null && isPull(thing) ? thing.head : item.head,
			tries: fromZero || aRound ? 0 : item.tries + (and.includes("count a try") ? 1 : 0),
			rounds: fromZero ? 0 : item.rounds + (aRound ? 1 : 0),
			shown: shownAfter(to, event, item, thing),
			...groundworkAfter(to, about, decisionBy(event, said)),
			...toldAfter(to, about, this.#unposted.forPerson.get(item.key)),
			since: this.#given.now,
			repairedHead: repairedHeadAfter(to, fromZero, item),
			setupFails: setupFailsAfter(to, about),
			// A session gets a folder, and that stays until the clean-up.
			leftovers: TASKS[to] ? "Its folder and its branch are still to be removed." : item.leftovers,
		};
	}

	#doWhatItSays({ and = [] }: Row, before: Case, after: Case): void {
		if (and.includes("ask a person")) this.#act(cardFor(after, this.#seen.repository));
		if (and.includes("start a session")) this.#act(this.#startOf(after));
		const pull = pullTextOf(before);
		if (and.includes("open the pull request") && pull !== null) this.pulls.push(pullToOpen(after, pull));
		if (and.includes("merge exactly this commit"))
			this.merges.push({ item: after.item, head: after.item.head ?? pullOf(after).head });
		const verdict = verdictOf(before);
		if (and.includes("post the review") && verdict !== null)
			this.reviews.push({ item: after.item, pull: pullOf(after), verdict, begun: before.item.since });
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
			facts: factsFor(task, about, this.#seen.repository.defaultBranch, this.#wishBehind(about)),
			branch: task === "review" || task === "check" ? null : item.branch,
			head: item.head,
			folder: "",
			env: {},
		};
	}

	#wishBehind({ item, thing }: Case): Wish {
		const { repository, issues } = this.#seen;
		const ticket = this.#given.tickets.find((each) => branchFor(asIssue(each, repository.name)) === item.branch);
		const closes = thing !== null && isPull(thing) ? thing.closes : [];
		return {
			ticket: ticket ?? null,
			decision: thing?.trusted === true ? this.#decisionBehind(item, closes) : null,
			open: this.#openBeside(item, thing),
			issues: closes.map((number) => {
				const issue = issues.find((each) => each.number === number) ?? null;
				const known = this.items.get(`${repository.name}#${number}`);
				// While the card is open, `shown` says what was asked about, not what was allowed.
				const allowed = known === undefined || known.state === "asked" ? null : known.shown;
				return { number, issue, allowed: issue !== null && isAllowed(issue, allowed) };
			}),
		};
	}

	/** The issue or ticket that a pull request solves may have been decided otherwise than it is written. */
	#decisionBehind({ kind, branch }: Item, closes: readonly number[]): string | null {
		if (kind !== "pull") return null;
		const isBehind = (item: Item) =>
			item.kind !== "pull" &&
			((branch !== null && item.branch === branch) || (item.number !== null && closes.includes(item.number)));
		const item = [...this.items.values()].find(isBehind);
		if (item === undefined) return null;
		const { issues, repository } = this.#seen;
		const isIts = (thing: Issue) => keyOf(thing, repository.name) === item.key;
		return decisionAbout({ item, thing: [...issues, ...this.#ticketsAsIssues()].find(isIts) ?? null });
	}

	#ticketsAsIssues(): readonly Issue[] {
		return this.#given.tickets.map((ticket) => asIssue(ticket, this.#seen.repository.name));
	}

	/**
	 * What people who may write here have open besides: a check looks whether it belongs together. Tickets are private, so a
	 * session that reads a stranger's words hears of none.
	 */
	#openBeside({ key }: Item, wish: Case["thing"]): Wish["open"] {
		const { issues, pulls, repository } = this.#seen;
		const tickets = wish?.trusted === true ? this.#ticketsAsIssues() : [];
		return [...issues, ...tickets, ...pulls]
			.filter((thing) => thing.trusted && keyOf(thing, repository.name) !== key)
			.map((thing) => ({ number: thing.number, title: titleForAgents(thing), url: thing.url }));
	}

	#isWantedAsItIs({ key }: Item): boolean {
		const { name } = this.#seen.repository;
		return this.#given.tickets.some((ticket) => ticket.asItIs === true && asIssue(ticket, name).key === key);
	}

	/** In this repository alone, so that no long queue is begun: over all of them the plugin counts (`schedule.ts`). */
	#roomFor(item: Item): Pick<Case, "freeAgents" | "freeCards"> {
		const others = [...this.items.values()].filter(({ key }) => key !== item.key);
		return {
			freeAgents: this.#given.settings.agents - [...others, item].filter(({ state }) => TASKS[state]).length,
			freeCards: MOST_OUTSIDER_CARDS - others.filter(({ state }) => state === "asked").length,
		};
	}

	/** A run counts for the task and the commit it was started for. */
	#runOf({ key, state, head }: Item): Case["run"] {
		const isIts = (run: TickInput["runs"][number]) =>
			run.key === key && run.task === TASKS[state] && run.head === head;
		return this.#given.runs.find(isIts) ?? null;
	}

	/** `null`: nobody answered the card that is open. */
	#answerFor({ key, state }: Item): ReturnType<typeof readAnswer> | null {
		const answer = this.#given.answers.find((each) => each.key === key && each.card === CARDS[state]);
		return answer ? readAnswer(answer.card, answer.answer) : null;
	}

	#ownPullOf(item: Item): Case["ownPull"] {
		if (item.kind === "pull") return "none";
		const solvesIt = ({ trusted, isOwnBranch, branch, closes }: Pull) =>
			trusted && ((isOwnBranch && branch === item.branch) || (item.number !== null && closes.includes(item.number)));
		return this.#seen.pulls.some(solvesIt) ? "open" : (this.#seen.ownPullEndings.get(item.key) ?? "none");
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
		return whatIsPrivateIn([title, body, ...own].join("\n"), privateFor(this.#given, this.#seen.repository));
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

function pullToOpen(about: Case, { title, text }: { readonly title: string; readonly text: string }): PullToOpen {
	const { item } = about;
	const issue = issueOf(about);
	return {
		item,
		title,
		body: closing(text, issue.number === null ? [] : [issue.number]),
		branch: item.branch ?? "",
		weaknessIsPublic: issue.number !== null && tellsAWeakness(`${issue.title}\n${issue.body}`),
	};
}

/** What may not be posted in this repository. */
export function privateFor({ settings, tickets, items }: TickInput, { isPublic }: Repository): Private {
	return { words: isPublic ? settings.privateWords : [], tickets, passages: privatePassages(items) };
}

function newItem(key: string, thing: Issue | Pull, now: string): Item {
	return {
		key,
		kind: kindOf(thing),
		number: thing.number,
		title: titleForAgents(thing),
		isByOutsider: !thing.trusted,
		url: thing.url,
		state: "found",
		head: isPull(thing) ? thing.head : null,
		branch: branchOf(thing),
		tries: 0,
		rounds: 0,
		shown: null,
		since: now,
		note: "",
		checked: null,
		groundwork: null,
		weakened: [],
		secret: null,
		told: null,
		visible: [],
		forPerson: null,
		repairedHead: null,
		setupFails: null,
		leftovers: null,
	};
}

/** Its branch in this repository; `null`: a pull request out of a fork has none here, whatever it is called. */
function branchOf(thing: Issue | Pull): string | null {
	if (!isPull(thing)) return branchFor(thing);
	return thing.isOwnBranch ? thing.branch : null;
}

/** What GitHub or the ticket says now. The plugin writes a new ticket's line itself, and leaves the branch to us. */
function asSeen(item: Item, thing: Issue | Pull): Item {
	const branch = isPull(thing) ? branchOf(thing) : (item.branch ?? branchOf(thing));
	return { ...item, title: titleForAgents(thing), isByOutsider: !thing.trusted, url: thing.url, branch };
}

/** Each review says anew what isn't for the public. Until the next one, what the last one said stays. */
function toldAfter(to: State, about: Case, toDo: string | undefined): Pick<Item, "secret" | "told" | "forPerson"> {
	if (DONE.includes(to)) return { secret: null, told: null, forPerson: null };
	const verdict = about.item.state === "reviewing" ? verdictOf(about) : null;
	if (verdict !== null)
		return {
			secret: textOfPrivate(verdict, true),
			told: textOfPrivate(verdict, false),
			forPerson:
				[textOf(verdict.findings.filter(({ isForPerson, isPrivate }) => isForPerson && !isPrivate)), toDo]
					.filter(Boolean)
					.join("\n\n") || null,
		};
	const { secret, told, forPerson } = about.item;
	return { secret, told: to === "found" ? null : told, forPerson };
}

function textOfPrivate(verdict: Verdict, blocking: boolean): string | null {
	return textOf(privateFindings(verdict).filter((finding) => finding.blocking === blocking));
}

function textOf(findings: readonly Finding[]): string | null {
	const texts = findings.map(({ file, line, text }) =>
		[[file, line].filter(Boolean).join(":"), text].filter(Boolean).join(": "),
	);
	return texts.length === 0 ? null : texts.join("\n\n");
}

function repairedHeadAfter(to: State, fromZero: boolean, { head, repairedHead }: Item): string | null {
	if (to === "fixing") return head;
	return fromZero ? null : repairedHead;
}

/** It is said of one commit: what starts afresh or is over knows nothing of it. */
function setupFailsAfter(to: State, { item, run }: Case): string | null {
	if (to === "found" || DONE.includes(to)) return null;
	return run?.setupFails ?? item.setupFails;
}

/** A no and a changed text forget what was shown: only a yes lets it through later. */
function shownAfter(to: State, event: Event, item: Item, thing: Issue | Pull | null): string | null {
	const isAskedAbout = to === "asked" || (to === "stuck" && item.kind === "main");
	if (isAskedAbout && thing !== null) return fingerprintOf(thing);
	return item.state === "asked" && event !== "a person says yes" ? null : item.shown;
}
